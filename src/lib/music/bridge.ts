/**
 * Isolated-world bridge for music tabs. Connects the MAIN-world media engine
 * (which cannot use chrome.* APIs) to the service worker, and owns the
 * in-page warning UI.
 */
import {
  BRIDGE_TO_ENGINE_EVENT,
  ENGINE_TO_BRIDGE_EVENT,
  type BackgroundToMusic,
  type BridgeToEngine,
  type EngineToBridge,
  type MusicToBackground,
} from '../messages';
import { DEFAULT_GUARD, type GuardState, type MusicSiteId, type PlayOutcome } from '../types';
import { detectMusicSite } from '../platforms';
import { hideOverlay, showOverlay } from './overlay';

declare global {
  interface Window {
    __pausemateBridge?: { dispose(): void };
  }
}

interface Reply {
  paused?: boolean;
  outcome?: PlayOutcome;
  playing: boolean;
  controllable: boolean;
}

export function installBridge() {
  // A previous copy (e.g. from before an extension update) is orphaned: replace it.
  window.__pausemateBridge?.dispose();

  const site: MusicSiteId = detectMusicSite(location.href);
  let guard: GuardState = { ...DEFAULT_GUARD };
  let nextId = 1;
  const pending = new Map<number, (r: Reply) => void>();
  let lastState = { playing: false, controllable: false, title: document.title };

  const alive = () => {
    try {
      return !!chrome.runtime?.id;
    } catch {
      return false;
    }
  };

  const toEngine = (msg: BridgeToEngine) =>
    document.dispatchEvent(new CustomEvent(BRIDGE_TO_ENGINE_EVENT, { detail: JSON.stringify(msg) }));

  function command(
    cmd: { command: 'pause-for-speech' | 'pause-by-user' | 'get-state' } | { command: 'resume'; mode: 'auto' | 'manual' | 'play-anyway' },
    timeoutMs = 2500,
  ): Promise<Reply | null> {
    const id = nextId++;
    return new Promise((resolve) => {
      const t = setTimeout(() => {
        pending.delete(id);
        resolve(null);
      }, timeoutMs);
      pending.set(id, (r) => {
        clearTimeout(t);
        resolve(r);
      });
      toEngine({ kind: 'command', id, ...cmd } as BridgeToEngine);
    });
  }

  async function toBackground(msg: MusicToBackground) {
    if (!alive()) return dispose();
    try {
      const r = (await chrome.runtime.sendMessage(msg)) as { guard?: GuardState } | undefined;
      if (r?.guard) setGuard(r.guard);
    } catch {
      /* service worker restarting; next state change will resync */
    }
  }

  function setGuard(g: GuardState) {
    guard = { ...DEFAULT_GUARD, ...g };
    toEngine({ kind: 'guard', guard });
  }

  // ─── engine → bridge ─────────────────────────────────────────────────────
  const onEngine = (e: Event) => {
    if (!alive()) return dispose();
    let msg: EngineToBridge;
    try {
      msg = JSON.parse(String((e as CustomEvent).detail));
    } catch {
      return;
    }
    switch (msg.kind) {
      case 'ready':
        toEngine({ kind: 'guard', guard });
        void command({ command: 'get-state' }).then((r) => {
          if (!r) return;
          lastState = { playing: r.playing, controllable: r.controllable, title: lastState.title };
          void toBackground({ target: 'background', type: 'MUSIC_HELLO', site, ...lastState });
        });
        break;
      case 'reply':
        pending.get(msg.id)?.({
          paused: msg.paused,
          outcome: msg.outcome,
          playing: msg.playing,
          controllable: msg.controllable,
        });
        pending.delete(msg.id);
        break;
      case 'state':
        lastState = { playing: msg.playing, controllable: msg.controllable, title: msg.title };
        if (msg.playing) hideOverlay();
        void toBackground({ target: 'background', type: 'MUSIC_STATE', site, cause: msg.cause, ...lastState });
        break;
      case 'blocked-play':
        showOverlay({
          kind: msg.reason,
          platformName: guard.platformName,
          onPlayAnyway: () => void command({ command: 'resume', mode: 'play-anyway' }),
        });
        break;
    }
  };
  document.addEventListener(ENGINE_TO_BRIDGE_EVENT, onEngine);

  // ─── background → bridge ─────────────────────────────────────────────────
  const onRuntime = (raw: unknown, _sender: chrome.runtime.MessageSender, sendResponse: (r: unknown) => void) => {
    const msg = raw as BackgroundToMusic;
    if (!msg || msg.target !== 'music') return false;
    switch (msg.type) {
      case 'GUARD':
        setGuard(msg.guard);
        sendResponse({ ok: true });
        return false;
      case 'PAUSE_FOR_SPEECH':
        void command({ command: 'pause-for-speech' }).then((r) => sendResponse({ paused: r?.paused ?? false }));
        return true;
      case 'PAUSE_BY_USER':
        hideOverlay();
        void command({ command: 'pause-by-user' }).then((r) => sendResponse({ paused: r?.paused ?? false }));
        return true;
      case 'RESUME':
        hideOverlay();
        void command({ command: 'resume', mode: msg.mode }, 4000).then((r) =>
          sendResponse({ outcome: r?.outcome ?? 'error' }),
        );
        return true;
      case 'GET_STATE':
        sendResponse({ site, ...lastState });
        return false;
      case 'SHOW_TOAST':
        showOverlay({ kind: 'info', text: msg.text });
        sendResponse({ ok: true });
        return false;
    }
    return false;
  };
  chrome.runtime.onMessage.addListener(onRuntime);

  function dispose() {
    document.removeEventListener(ENGINE_TO_BRIDGE_EVENT, onEngine);
    try {
      chrome.runtime.onMessage.removeListener(onRuntime);
    } catch {
      /* context invalidated */
    }
    if (window.__pausemateBridge?.dispose === dispose) delete window.__pausemateBridge;
  }
  window.__pausemateBridge = { dispose };

  // If the engine was already installed (late injection), ask it to announce.
  void command({ command: 'get-state' }, 800).then((r) => {
    if (!r) return; // engine will announce 'ready' when it loads
    lastState = { playing: r.playing, controllable: r.controllable, title: document.title };
    void toBackground({ target: 'background', type: 'MUSIC_HELLO', site, ...lastState });
  });
}
