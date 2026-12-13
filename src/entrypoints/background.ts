/**
 * PauseMate background service worker — the controller.
 *
 * Responsibilities:
 *  - Owns the controller state (persisted in chrome.storage.session so it
 *    survives service-worker suspension; Chrome may kill this worker any time).
 *  - Serialises every event through the pure state machine in lib/controller.
 *  - Executes effects: tab capture, offscreen lifecycle, music commands, timers.
 *  - Pushes "guard" state to music tabs so they can react to Play instantly.
 *
 * Nothing here relies on in-memory globals surviving: the cache is re-hydrated
 * from storage on every worker start.
 */
import { reduce, deriveGuard, isMonitoring, type ControllerEffect, type ControllerEvent } from '@/lib/controller/machine';
import {
  isBackgroundMessage,
  type BackgroundMessage,
  type BackgroundToMeeting,
  type BackgroundToMusic,
  type BackgroundToOffscreen,
  type OffscreenStatus,
  type ResumeResponse,
} from '@/lib/messages';
import { detectMeetingPlatform, detectMusicSite, isCapturableUrl } from '@/lib/platforms';
import { EXTRA_SITES, type ExtraSite } from '@/lib/sites';
import { TOGGLE_COMMAND } from '@/lib/commands';
import { loadSettings, onSettingsChanged } from '@/lib/settings';
import { INITIAL_STATE, type ControllerState, type GuardState, type PlayOutcome, type Settings } from '@/lib/types';

const STATE_KEY = 'controller';
const REMINDED_KEY = 'remindedMeetings';
const OFFSCREEN_PATH = 'offscreen.html';

export default defineBackground(() => {
  // ─── State + settings cache (re-hydrated on every worker start) ──────────
  let state: ControllerState | null = null;
  let settings: Settings | null = null;
  let lastGuardJson = '';
  const controlFrameSeen = new Map<number, number>();
  let queue: Promise<unknown> = Promise.resolve();

  async function getState(): Promise<ControllerState> {
    if (!state) {
      const stored = (await chrome.storage.session.get(STATE_KEY))[STATE_KEY] as ControllerState | undefined;
      state = stored ? { ...INITIAL_STATE, ...stored } : { ...INITIAL_STATE };
    }
    return state;
  }
  async function getSettings(): Promise<Settings> {
    if (!settings) settings = await loadSettings();
    return settings;
  }

  /**
   * Serialised event dispatch. Effects are executed right after the reducer
   * (before persisting) so a speech pause reaches music tabs with minimal delay.
   */
  function dispatch(event: ControllerEvent): Promise<ControllerState> {
    const run = async () => {
      const current = await getState();
      const cfg = await getSettings();
      const { state: next, effects } = reduce(current, event, cfg, Date.now());
      state = next;
      if (effects.length) void runEffects(effects);
      if (next !== current) {
        await chrome.storage.session.set({ [STATE_KEY]: next });
        void afterStateChange(next, cfg);
      }
      return next;
    };
    const p = queue.then(run, run);
    queue = p.catch((e) => console.error('[PauseMate] dispatch failed', event.type, e));
    return p;
  }

  // ─── Effects ─────────────────────────────────────────────────────────────
  async function runEffects(effects: ControllerEffect[]) {
    for (const effect of effects) {
      try {
        await runEffect(effect);
      } catch (e) {
        console.error('[PauseMate] effect failed', effect.type, e);
      }
    }
  }

  async function runEffect(effect: ControllerEffect) {
    switch (effect.type) {
      case 'PAUSE_TABS': {
        // Fire to all tabs in parallel; each tab reports what it actually paused.
        const msg: BackgroundToMusic = {
          target: 'music',
          type: effect.reason === 'speech' ? 'PAUSE_FOR_SPEECH' : 'PAUSE_BY_USER',
        };
        for (const tabId of effect.tabIds) sendToTab(tabId, msg).catch(() => dispatch({ type: 'TAB_GONE', tabId }));
        return;
      }
      case 'RESUME_TABS': {
        const results = await Promise.all(
          effect.tabIds.map(async (tabId) => {
            try {
              const r = (await sendToTab(tabId, { target: 'music', type: 'RESUME', mode: effect.mode })) as
                | ResumeResponse
                | undefined;
              return { tabId, outcome: (r?.outcome ?? 'error') as PlayOutcome };
            } catch {
              return { tabId, outcome: 'error' as PlayOutcome };
            }
          }),
        );
        await dispatch({ type: 'RESUME_RESULTS', mode: effect.mode, results });
        return;
      }
      case 'START_TIMER': {
        // Primary countdown lives in the offscreen document (alive while monitoring).
        await sendToOffscreen({
          target: 'offscreen',
          type: 'START_RESUME_TIMER',
          sessionId: effect.sessionId,
          token: effect.token,
          delayMs: effect.delayMs,
        }).catch(() => undefined);
        // Backup in case the offscreen timer message is lost; the reducer ignores duplicates.
        setTimeout(() => {
          void dispatch({ type: 'RESUME_TIMER_FIRED', sessionId: effect.sessionId, token: effect.token });
        }, effect.delayMs + 750);
        return;
      }
      case 'CANCEL_TIMER':
        await sendToOffscreen({ target: 'offscreen', type: 'CANCEL_RESUME_TIMER', token: effect.token }).catch(
          () => undefined,
        );
        return;
      case 'SET_SENSITIVITY':
        await sendToOffscreen({ target: 'offscreen', type: 'SET_SENSITIVITY', sensitivity: effect.sensitivity }).catch(
          () => undefined,
        );
        return;
      case 'START_CAPTURE':
        await startCapture(effect.tabId, effect.sessionId);
        return;
      case 'STOP_CAPTURE':
        await stopCapture();
        return;
    }
  }

  // ─── Offscreen document lifecycle ────────────────────────────────────────
  let creatingOffscreen: Promise<void> | null = null;

  async function hasOffscreen(): Promise<boolean> {
    const contexts = await chrome.runtime.getContexts({
      contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
      documentUrls: [chrome.runtime.getURL(OFFSCREEN_PATH)],
    });
    return contexts.length > 0;
  }

  async function ensureOffscreen() {
    if (await hasOffscreen()) return;
    if (!creatingOffscreen) {
      creatingOffscreen = chrome.offscreen
        .createDocument({
          url: OFFSCREEN_PATH,
          // USER_MEDIA: we consume a tab-capture stream with getUserMedia. This
          // reason has no idle auto-close, unlike AUDIO_PLAYBACK (30 s of silence).
          reasons: [chrome.offscreen.Reason.USER_MEDIA],
          justification:
            'Captures the meeting tab audio, plays it back so the user still hears the meeting, and runs local speech detection.',
        })
        .finally(() => {
          creatingOffscreen = null;
        });
    }
    await creatingOffscreen;
  }

  function sendToOffscreen(msg: BackgroundToOffscreen): Promise<unknown> {
    return chrome.runtime.sendMessage(msg);
  }

  async function startCapture(tabId: number, sessionId: number) {
    try {
      const tab = await chrome.tabs.get(tabId);
      // tab.url is only visible with an activeTab grant; when it is unknown, let
      // getMediaStreamId below give Chrome's authoritative answer.
      if (tab.url && !isCapturableUrl(tab.url)) throw new Error('Chrome does not allow capturing this page.');
      await ensureOffscreen();
      // Clean up anything left over (e.g. after a worker restart) — Chrome refuses
      // to capture a tab that already has an active capture stream.
      await sendToOffscreen({ target: 'offscreen', type: 'STOP_CAPTURE' }).catch(() => undefined);
      // Requires the activeTab grant obtained when the user opened the popup on this tab.
      const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tabId });
      const cfg = await getSettings();
      const reply = (await sendToOffscreen({
        target: 'offscreen',
        type: 'START_CAPTURE',
        sessionId,
        streamId,
        sensitivity: cfg.sensitivity,
      })) as { ok: boolean; error?: string } | undefined;
      if (!reply?.ok) throw new Error(reply?.error ?? 'The audio engine did not respond.');
      await dispatch({ type: 'CAPTURE_STARTED', sessionId });
    } catch (e) {
      await dispatch({ type: 'CAPTURE_FAILED', sessionId, error: friendlyCaptureError(e) });
    }
  }

  async function stopCapture() {
    if (!(await hasOffscreen())) return;
    await sendToOffscreen({ target: 'offscreen', type: 'STOP_CAPTURE' }).catch(() => undefined);
    // Closing the document guarantees every track, AudioContext and ONNX session is released.
    await chrome.offscreen.closeDocument().catch(() => undefined);
  }

  function friendlyCaptureError(e: unknown): string {
    const msg = e instanceof Error ? e.message : String(e);
    if (/activeTab|not been invoked|invoked/i.test(msg)) {
      return 'Chrome needs you to open PauseMate while the meeting tab is active. Switch to the meeting tab, open PauseMate, then press Start.';
    }
    if (/active stream/i.test(msg)) return 'This tab is already being captured. Stop monitoring, then try again.';
    return msg;
  }

  // ─── Music tabs ──────────────────────────────────────────────────────────
  function sendToTab(tabId: number, msg: BackgroundToMusic): Promise<unknown> {
    return chrome.tabs.sendMessage(tabId, msg, { frameId: 0 });
  }

  async function afterStateChange(s: ControllerState, cfg: Settings) {
    // Push guard state to music tabs when it changes (mic / speech / monitoring).
    const guard = deriveGuard(s, cfg);
    const json = JSON.stringify(guard);
    if (json !== lastGuardJson) {
      lastGuardJson = json;
      for (const t of Object.values(s.musicTabs)) {
        sendToTab(t.tabId, { target: 'music', type: 'GUARD', guard }).catch(() => undefined);
      }
    }
    await updateBadge(s);
  }

  async function updateBadge(s: ControllerState) {
    let text = '';
    let color = '#5f6b7a';
    if (s.notice) {
      text = '!';
      color = '#c2410c';
    } else if (s.monitoring === 'active') {
      text = s.speech === 'speaking' ? 'TALK' : 'ON';
      color = s.speech === 'speaking' ? '#b45309' : '#0f766e';
    } else if (s.monitoring === 'starting') {
      text = '…';
    } else if (s.monitoring === 'error') {
      text = 'ERR';
      color = '#b91c1c';
    }
    await chrome.action.setBadgeText({ text });
    await chrome.action.setBadgeBackgroundColor({ color });
  }

  async function currentGuard(): Promise<GuardState> {
    return deriveGuard(await getState(), await getSettings());
  }

  // ─── Message routing ─────────────────────────────────────────────────────
  chrome.runtime.onMessage.addListener((raw, sender, sendResponse) => {
    if (!isBackgroundMessage(raw)) return false;
    handleMessage(raw, sender).then(
      (r) => sendResponse(r ?? { ok: true }),
      (e) => sendResponse({ ok: false, error: e instanceof Error ? e.message : String(e) }),
    );
    return true; // async response
  });

  async function handleMessage(msg: BackgroundMessage, sender: chrome.runtime.MessageSender): Promise<unknown> {
    const tabId = sender.tab?.id;
    switch (msg.type) {
      // popup
      case 'START_MONITORING': {
        const tab = await chrome.tabs.get(msg.tabId);
        const s = await dispatch({
          type: 'MONITORING_REQUESTED',
          tabId: msg.tabId,
          platform: detectMeetingPlatform(tab.url),
        });
        return { ok: s.error === null, error: s.error };
      }
      case 'STOP_MONITORING':
        await dispatch({ type: 'STOP_REQUESTED' });
        return;
      case 'PAUSE_MUSIC':
        await dispatch({ type: 'MANUAL_PAUSE' });
        return;
      case 'RESUME_MUSIC':
        await dispatch({ type: 'MANUAL_RESUME', confirmedMic: msg.confirmedMic === true });
        return;
      case 'DISMISS_NOTICE':
        await dispatch({ type: 'DISMISS_NOTICE' });
        return;
      case 'FOCUS_TAB': {
        const tab = await chrome.tabs.update(msg.tabId, { active: true });
        if (tab?.windowId !== undefined) await chrome.windows.update(tab.windowId, { focused: true });
        return;
      }
      case 'CONTROL_TAB':
        return injectGenericMusic(msg.tabId);

      // offscreen
      case 'OFFSCREEN_READY':
        return;
      case 'CAPTURE_STARTED':
        await dispatch({ type: 'CAPTURE_STARTED', sessionId: msg.sessionId });
        return;
      case 'CAPTURE_FAILED':
        await dispatch({ type: 'CAPTURE_FAILED', sessionId: msg.sessionId, error: msg.error });
        return;
      case 'CAPTURE_ENDED':
        await dispatch({ type: 'CAPTURE_ENDED', sessionId: msg.sessionId, reason: msg.reason });
        return;
      case 'SPEECH_START':
        await dispatch({ type: 'SPEECH_START', sessionId: msg.sessionId, at: msg.at });
        return;
      case 'SPEECH_END':
        await dispatch({ type: 'SPEECH_END', sessionId: msg.sessionId, at: msg.at });
        return;
      case 'RESUME_TIMER_FIRED':
        await dispatch({ type: 'RESUME_TIMER_FIRED', sessionId: msg.sessionId, token: msg.token });
        return;
      case 'KEEPALIVE': {
        // Heartbeat from the offscreen document keeps this worker warm while
        // monitoring so a speech pause never waits for a cold start. Also a
        // safety net: fire an overdue countdown if its timer message was lost.
        const s = await getState();
        if (s.resumeTimer && Date.now() > s.resumeTimer.deadline + 1500) {
          await dispatch({ type: 'RESUME_TIMER_FIRED', sessionId: s.sessionId, token: s.resumeTimer.token });
        }
        return;
      }

      // meeting content script
      case 'MIC_STATE': {
        if (tabId === undefined) return;
        // Zoom's client lives in an iframe: a frame that HAS the mic control
        // outranks a top frame that doesn't, for as long as it keeps reporting.
        const now = Date.now();
        if (msg.hasControl) controlFrameSeen.set(tabId, now);
        else if ((controlFrameSeen.get(tabId) ?? 0) > now - 15_000 && sender.frameId !== undefined) return;
        await dispatch({
          type: 'MIC_STATE',
          tabId,
          platform: msg.platform,
          mic: msg.mic,
          inCall: msg.inCall,
          detail: msg.detail,
        });
        void maybeRemind(tabId, sender, msg.inCall);
        return;
      }

      // music content script
      case 'MUSIC_HELLO':
      case 'MUSIC_STATE': {
        if (tabId === undefined || sender.frameId !== 0) return;
        const s = await getState();
        if (s.meetingTabId === tabId) return; // never treat the meeting tab as music
        await dispatch({
          type: 'MUSIC_STATE',
          tabId,
          site: msg.site,
          title: msg.title,
          playing: msg.playing,
          controllable: msg.controllable,
          cause: msg.type === 'MUSIC_HELLO' ? 'snapshot' : msg.cause,
        });
        return { guard: await currentGuard() };
      }
    }
  }

  // ─── Generic sites: user-initiated injection via activeTab ──────────────
  async function injectGenericMusic(tabId: number) {
    const tab = await chrome.tabs.get(tabId);
    if (!isCapturableUrl(tab.url)) return { ok: false, error: 'PauseMate cannot control media on this page.' };
    if (detectMeetingPlatform(tab.url) !== 'unknown' || (await getState()).meetingTabId === tabId) {
      return { ok: false, error: 'This is a meeting tab — PauseMate will not pause meeting audio.' };
    }
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content-scripts/music-engine.js'], world: 'MAIN' });
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content-scripts/music-bridge.js'] });
    return { ok: true };
  }

  // ─── Tab lifecycle ───────────────────────────────────────────────────────
  chrome.tabs.onRemoved.addListener((tabId) => {
    void dispatch({ type: 'TAB_GONE', tabId });
  });

  chrome.tabs.onUpdated.addListener((tabId, change) => {
    if (!change.url) return;
    void (async () => {
      const s = await getState();
      const music = s.musicTabs[String(tabId)];
      // Supported music tab navigated to another site. (Generic tabs are pruned
      // automatically when a command to them fails.)
      if (music && music.site !== 'generic' && detectMusicSite(change.url) !== music.site) {
        await dispatch({ type: 'TAB_GONE', tabId });
      }
      const meeting = s.meetingTabs[String(tabId)];
      if (meeting && detectMeetingPlatform(change.url) !== meeting.platform) {
        // Left the meeting site: the mic state can no longer be verified.
        await dispatch({
          type: 'MIC_STATE',
          tabId,
          platform: detectMeetingPlatform(change.url),
          mic: 'unknown',
          inCall: false,
          detail: 'Tab left the meeting site.',
        });
      }
    })();
  });

  // ─── Settings ────────────────────────────────────────────────────────────
  onSettingsChanged((next, prev) => {
    settings = next;
    void dispatch({ type: 'SETTINGS_CHANGED', prev, next });
  });

  // ─── Recovery after worker restart / install ─────────────────────────────
  async function recover() {
    const s = await getState();
    if (isMonitoring(s)) {
      let alive = false;
      if (await hasOffscreen()) {
        const status = (await sendToOffscreen({ target: 'offscreen', type: 'PING' }).catch(() => null)) as
          | OffscreenStatus
          | null;
        alive = !!status?.capturing && status.sessionId === s.sessionId;
      }
      if (!alive) await dispatch({ type: 'OFFSCREEN_LOST' });
    }
    await updateBadge(await getState());
  }

  interface ScriptSpec {
    matches: string[];
    js: string[];
    allFrames?: boolean;
    world?: 'MAIN' | 'ISOLATED';
  }

  /** Inject content scripts into tabs that were open before install/update or before a site was enabled. */
  async function injectIntoOpenTabs(specs: ScriptSpec[]) {
    for (const cs of specs) {
      if (!cs.matches.length || !cs.js.length) continue;
      const tabs = await chrome.tabs.query({ url: cs.matches });
      for (const tab of tabs) {
        if (tab.id === undefined || tab.discarded) continue;
        chrome.scripting
          .executeScript({
            target: { tabId: tab.id, allFrames: cs.allFrames ?? false },
            files: cs.js,
            world: cs.world ?? 'ISOLATED',
          })
          .catch(() => undefined);
      }
    }
  }

  const manifestScripts = (): ScriptSpec[] =>
    (chrome.runtime.getManifest().content_scripts ?? []).map((cs) => ({
      matches: cs.matches ?? [],
      js: cs.js ?? [],
      allFrames: cs.all_frames ?? false,
      world: (cs as { world?: 'MAIN' | 'ISOLATED' }).world ?? 'ISOLATED',
    }));

  // ─── Optional sites (Settings → More sites) ──────────────────────────────
  // The permission is the switch: when the user grants a site, its scripts are
  // registered; when they remove it, the scripts are unregistered.
  const DYNAMIC_PREFIX = 'pm-extra-';
  let syncing: Promise<void> = Promise.resolve();

  function syncExtraSites() {
    syncing = syncing.then(doSyncExtraSites, doSyncExtraSites).catch((e) => {
      console.error('[PauseMate] could not sync optional sites', e);
    });
    return syncing;
  }

  async function doSyncExtraSites() {
    const enabled: ExtraSite[] = [];
    for (const site of EXTRA_SITES) {
      if (await chrome.permissions.contains({ origins: site.origins })) enabled.push(site);
    }
    const meetingMatches = enabled.filter((s) => s.kind === 'meeting').flatMap((s) => s.origins);
    const musicMatches = enabled.filter((s) => s.kind === 'music').flatMap((s) => s.origins);

    const existing = (await chrome.scripting.getRegisteredContentScripts())
      .map((c) => c.id)
      .filter((id) => id.startsWith(DYNAMIC_PREFIX));
    if (existing.length) await chrome.scripting.unregisterContentScripts({ ids: existing });

    const specs: (ScriptSpec & { id: string; runAt: 'document_start' | 'document_idle' })[] = [];
    if (meetingMatches.length) {
      specs.push({
        id: `${DYNAMIC_PREFIX}meeting`,
        matches: meetingMatches,
        js: ['content-scripts/meeting.js'],
        allFrames: true,
        runAt: 'document_idle',
      });
    }
    if (musicMatches.length) {
      specs.push(
        {
          id: `${DYNAMIC_PREFIX}music-engine`,
          matches: musicMatches,
          js: ['content-scripts/music-engine.js'],
          world: 'MAIN',
          runAt: 'document_start',
        },
        {
          id: `${DYNAMIC_PREFIX}music-bridge`,
          matches: musicMatches,
          js: ['content-scripts/music-bridge.js'],
          runAt: 'document_start',
        },
      );
    }
    if (specs.length) {
      await chrome.scripting.registerContentScripts(
        specs.map((s) => ({
          id: s.id,
          matches: s.matches,
          js: s.js,
          allFrames: s.allFrames ?? false,
          runAt: s.runAt,
          world: s.world ?? 'ISOLATED',
          persistAcrossSessions: true,
        })),
      );
      await injectIntoOpenTabs(specs);
    }
  }

  chrome.permissions.onAdded.addListener(() => void syncExtraSites());
  chrome.permissions.onRemoved.addListener(() => void syncExtraSites());

  // ─── Keyboard shortcut (chrome.commands) ─────────────────────────────────
  // Pressing the shortcut counts as invoking the extension on that tab, which
  // gives the same activeTab grant as clicking the toolbar icon.
  async function currentShortcut(): Promise<string> {
    const cmd = (await chrome.commands.getAll()).find((c) => c.name === TOGGLE_COMMAND);
    return cmd?.shortcut ?? '';
  }

  chrome.commands.onCommand.addListener((command, tab) => {
    if (command === TOGGLE_COMMAND) void onToggleCommand(tab);
  });

  async function onToggleCommand(tab?: chrome.tabs.Tab) {
    const cfg = await getSettings();
    if (!cfg.shortcutEnabled) return;
    const s = await getState();
    if (isMonitoring(s)) {
      await dispatch({ type: 'STOP_REQUESTED' });
      return;
    }
    const target = tab?.id !== undefined ? tab : (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0];
    if (target?.id === undefined) return;
    if (detectMusicSite(target.url) !== 'generic') {
      const key = await currentShortcut();
      sendToTab(target.id, {
        target: 'music',
        type: 'SHOW_TOAST',
        text: `This is a music tab. Switch to your meeting tab and press ${key || 'the shortcut'} there.`,
      }).catch(() => undefined);
      return;
    }
    await dispatch({ type: 'MONITORING_REQUESTED', tabId: target.id, platform: detectMeetingPlatform(target.url) });
  }

  // ─── "You joined a call" reminder ────────────────────────────────────────
  const reminded = new Set<string>();

  async function maybeRemind(tabId: number, sender: chrome.runtime.MessageSender, inCall: boolean) {
    if (!inCall) return;
    const page = sender.tab?.url ?? sender.url ?? '';
    const key = `${tabId}:${page.split(/[?#]/)[0]}`;
    if (reminded.has(key)) return;
    const cfg = await getSettings();
    if (!cfg.meetingReminderEnabled || isMonitoring(await getState())) return;
    const stored = ((await chrome.storage.session.get(REMINDED_KEY))[REMINDED_KEY] as string[] | undefined) ?? [];
    if (reminded.has(key) || stored.includes(key)) return; // shown before this worker restarted
    reminded.add(key);
    await chrome.storage.session.set({ [REMINDED_KEY]: [...stored, key].slice(-50) });
    const msg: BackgroundToMeeting = {
      target: 'meeting',
      type: 'SHOW_REMINDER',
      shortcut: cfg.shortcutEnabled ? await currentShortcut() : '',
    };
    chrome.tabs.sendMessage(tabId, msg, { frameId: sender.frameId ?? 0 }).catch(() => undefined);
  }

  // ─── Install / startup ───────────────────────────────────────────────────
  chrome.runtime.onInstalled.addListener((details) => {
    void injectIntoOpenTabs(manifestScripts());
    void syncExtraSites();
    if (details.reason === chrome.runtime.OnInstalledReason.INSTALL) {
      void chrome.tabs.create({ url: chrome.runtime.getURL('welcome.html') });
    }
  });
  chrome.runtime.onStartup.addListener(() => void syncExtraSites());
  void recover();
});
