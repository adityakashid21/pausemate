/**
 * PauseMate controller state machine.
 *
 * This module is PURE: no Chrome APIs, no timers, no I/O. `reduce()` takes the
 * current state + an event and returns the next state + a list of effects for
 * the service worker to execute. That makes every playback rule unit-testable.
 *
 * Core rules (see README "State machine"):
 *  - SPEECH_START cancels any pending resume and pauses music that is playing.
 *  - SPEECH_END never resumes music unless auto-resume is ON; then it starts a
 *    silence countdown. New speech during the countdown cancels it.
 *  - Only tabs PauseMate itself paused (pausedBy === 'extension') are ever
 *    auto-resumed. User pauses always win.
 *  - Auto-resume is held (not performed) when the mic warning applies.
 */
import type {
  ControllerState,
  GuardState,
  MeetingPlatformId,
  MeetingTabInfo,
  MicState,
  MusicChangeCause,
  MusicSiteId,
  MusicTabState,
  PlayOutcome,
  Settings,
} from '../types';
import { platformDisplayName } from '../platforms';

// ─── Events ────────────────────────────────────────────────────────────────
export type ControllerEvent =
  | { type: 'MONITORING_REQUESTED'; tabId: number; platform: MeetingPlatformId }
  | { type: 'CAPTURE_STARTED'; sessionId: number }
  | { type: 'CAPTURE_FAILED'; sessionId: number; error: string }
  | { type: 'CAPTURE_ENDED'; sessionId: number; reason: string }
  | { type: 'STOP_REQUESTED' }
  | { type: 'OFFSCREEN_LOST' }
  | { type: 'TAB_GONE'; tabId: number }
  | { type: 'SPEECH_START'; sessionId: number; at: number }
  | { type: 'SPEECH_END'; sessionId: number; at: number }
  | { type: 'RESUME_TIMER_FIRED'; sessionId: number; token: number }
  | {
      type: 'MUSIC_STATE';
      tabId: number;
      site: MusicSiteId;
      title: string;
      playing: boolean;
      controllable: boolean;
      cause: MusicChangeCause;
    }
  | {
      type: 'MIC_STATE';
      tabId: number;
      platform: MeetingPlatformId;
      mic: MicState;
      inCall: boolean;
      detail: string;
    }
  | { type: 'MANUAL_PAUSE' }
  | { type: 'MANUAL_RESUME'; confirmedMic: boolean }
  | { type: 'RESUME_RESULTS'; mode: 'auto' | 'manual'; results: { tabId: number; outcome: PlayOutcome }[] }
  | { type: 'SETTINGS_CHANGED'; prev: Settings; next: Settings }
  | { type: 'DISMISS_NOTICE' };

// ─── Effects ───────────────────────────────────────────────────────────────
export type ControllerEffect =
  | { type: 'START_CAPTURE'; tabId: number; sessionId: number }
  | { type: 'STOP_CAPTURE' }
  | { type: 'PAUSE_TABS'; tabIds: number[]; reason: 'speech' | 'user' }
  | { type: 'RESUME_TABS'; tabIds: number[]; mode: 'auto' | 'manual' }
  | { type: 'START_TIMER'; sessionId: number; token: number; delayMs: number }
  | { type: 'CANCEL_TIMER'; token: number }
  | { type: 'SET_SENSITIVITY'; sensitivity: Settings['sensitivity'] };

export interface ReduceResult {
  state: ControllerState;
  effects: ControllerEffect[];
}

// ─── Selectors ─────────────────────────────────────────────────────────────
export const isMonitoring = (s: ControllerState) => s.monitoring === 'active' || s.monitoring === 'starting';

export const musicTabList = (s: ControllerState): MusicTabState[] => Object.values(s.musicTabs);

export const tabsPausedByExtension = (s: ControllerState): number[] =>
  musicTabList(s)
    .filter((t) => !t.playing && t.pausedBy === 'extension')
    .map((t) => t.tabId);

export const anyMusicPlaying = (s: ControllerState) => musicTabList(s).some((t) => t.playing);

/**
 * Which meeting's microphone matters right now:
 *  1. the monitored meeting tab, if monitoring;
 *  2. otherwise the most recently updated meeting tab that is inside a call.
 */
export function activeMeeting(s: ControllerState): MeetingTabInfo | null {
  if (isMonitoring(s) && s.meetingTabId !== null) {
    return (
      s.meetingTabs[String(s.meetingTabId)] ?? {
        tabId: s.meetingTabId,
        platform: s.meetingPlatform,
        mic: 'unknown',
        inCall: true,
        micDetail: 'No microphone report from this tab yet.',
        updatedAt: 0,
      }
    );
  }
  const inCall = Object.values(s.meetingTabs).filter((m) => m.inCall);
  if (inCall.length === 0) return null;
  return inCall.reduce((a, b) => (b.updatedAt > a.updatedAt ? b : a));
}

/** The state pushed to music tabs so they can decide instantly when Play is pressed. */
export function deriveGuard(s: ControllerState, settings: Settings): GuardState {
  const speechActive = s.monitoring === 'active' && s.speech === 'speaking';
  const meeting = activeMeeting(s);
  let micWarning: GuardState['micWarning'] = 'none';
  if (settings.micWarningEnabled && meeting) {
    if (meeting.mic === 'on') micWarning = 'on';
    else if (meeting.mic === 'unknown') micWarning = 'unknown';
  }
  return {
    monitoring: isMonitoring(s),
    speechActive,
    micWarning,
    platformName: meeting ? platformDisplayName(meeting.platform) : '',
  };
}

// ─── Helpers ───────────────────────────────────────────────────────────────
function cancelTimer(state: ControllerState, effects: ControllerEffect[]): ControllerState {
  if (state.resumeTimer) {
    effects.push({ type: 'CANCEL_TIMER', token: state.resumeTimer.token });
    return { ...state, resumeTimer: null };
  }
  return state;
}

function startTimer(
  state: ControllerState,
  settings: Settings,
  now: number,
  effects: ControllerEffect[],
): ControllerState {
  const token = state.nextTimerToken;
  const delayMs = settings.autoResumeDelaySec * 1000;
  effects.push({ type: 'START_TIMER', sessionId: state.sessionId, token, delayMs });
  return { ...state, resumeTimer: { token, deadline: now + delayMs }, nextTimerToken: token + 1 };
}

/** Auto-resume countdown should run: auto-resume ON, silent, monitoring, something we paused. */
function shouldArmTimer(state: ControllerState, settings: Settings): boolean {
  return (
    settings.autoResumeEnabled &&
    state.monitoring === 'active' &&
    state.speech === 'silent' &&
    state.resumeTimer === null &&
    tabsPausedByExtension(state).length > 0
  );
}

function stopSession(state: ControllerState, effects: ControllerEffect[], error: string | null): ControllerState {
  let next = cancelTimer(state, effects);
  effects.push({ type: 'STOP_CAPTURE' });
  next = {
    ...next,
    monitoring: error ? 'error' : 'stopped',
    meetingTabId: null,
    meetingPlatform: 'unknown',
    speech: 'silent',
    error,
  };
  return next;
}

function withoutTab<T>(rec: Record<string, T>, tabId: number): Record<string, T> {
  const copy = { ...rec };
  delete copy[String(tabId)];
  return copy;
}

function removeFromNotice(state: ControllerState, tabId: number): ControllerState {
  if (!state.notice || !state.notice.tabIds.includes(tabId)) return state;
  const tabIds = state.notice.tabIds.filter((id) => id !== tabId);
  return { ...state, notice: tabIds.length ? { ...state.notice, tabIds } : null };
}

/** Explicit "Resume Music" from the popup: what should it play? */
export function manualResumeTargets(s: ControllerState): number[] {
  const ours = tabsPausedByExtension(s);
  if (ours.length) return ours;
  // Nothing PauseMate paused: the user explicitly asked, so resume the most
  // recently paused controllable tab (whatever paused it).
  const candidates = musicTabList(s).filter((t) => !t.playing && t.controllable && t.pausedBy !== 'ended');
  if (!candidates.length) return [];
  const latest = candidates.reduce((a, b) => (b.lastChangeAt > a.lastChangeAt ? b : a));
  return [latest.tabId];
}

// ─── Reducer ───────────────────────────────────────────────────────────────
export function reduce(
  state: ControllerState,
  event: ControllerEvent,
  settings: Settings,
  now: number,
): ReduceResult {
  const effects: ControllerEffect[] = [];
  let s = state;

  switch (event.type) {
    case 'MONITORING_REQUESTED': {
      if (isMonitoring(s)) {
        if (s.meetingTabId === event.tabId) break; // already monitoring this tab
        s = { ...s, error: 'PauseMate is already monitoring another tab. Stop it first.' };
        break;
      }
      const sessionId = s.sessionId + 1;
      s = {
        ...cancelTimer(s, effects),
        monitoring: 'starting',
        sessionId,
        meetingTabId: event.tabId,
        meetingPlatform: event.platform,
        speech: 'silent',
        error: null,
        notice: null,
        // The meeting tab is never treated as a music tab (we must not pause the meeting).
        musicTabs: withoutTab(s.musicTabs, event.tabId),
      };
      effects.push({ type: 'START_CAPTURE', tabId: event.tabId, sessionId });
      break;
    }

    case 'CAPTURE_STARTED': {
      if (event.sessionId !== s.sessionId || s.monitoring !== 'starting') break;
      s = { ...s, monitoring: 'active', error: null };
      break;
    }

    case 'CAPTURE_FAILED': {
      if (event.sessionId !== s.sessionId || !isMonitoring(s)) break;
      s = stopSession(s, effects, event.error);
      break;
    }

    case 'CAPTURE_ENDED': {
      if (event.sessionId !== s.sessionId || !isMonitoring(s)) break;
      s = stopSession(s, effects, `Meeting audio capture ended (${event.reason}). Start monitoring again.`);
      break;
    }

    case 'OFFSCREEN_LOST': {
      if (!isMonitoring(s)) break;
      s = stopSession(s, effects, 'Audio capture was interrupted by Chrome. Start monitoring again.');
      break;
    }

    case 'STOP_REQUESTED': {
      s = stopSession(s, effects, null);
      break;
    }

    case 'TAB_GONE': {
      const wasMeeting = s.meetingTabId === event.tabId && isMonitoring(s);
      s = {
        ...s,
        musicTabs: withoutTab(s.musicTabs, event.tabId),
        meetingTabs: withoutTab(s.meetingTabs, event.tabId),
      };
      s = removeFromNotice(s, event.tabId);
      if (wasMeeting) {
        s = stopSession(s, effects, null);
      } else if (s.resumeTimer && tabsPausedByExtension(s).length === 0) {
        s = cancelTimer(s, effects);
      }
      break;
    }

    case 'SPEECH_START': {
      if (event.sessionId !== s.sessionId || s.monitoring !== 'active') break;
      s = cancelTimer(s, effects);
      s = { ...s, speech: 'speaking', lastSpeechStartAt: event.at };
      // Ask EVERY known music tab to pause whatever is playing right now. The
      // tab itself knows the truth (our cached state may be stale) and reports
      // back with cause 'extension' only for media it actually paused.
      const tabIds = musicTabList(s).map((t) => t.tabId);
      if (tabIds.length) effects.push({ type: 'PAUSE_TABS', tabIds, reason: 'speech' });
      break;
    }

    case 'SPEECH_END': {
      if (event.sessionId !== s.sessionId || s.monitoring !== 'active') break;
      s = { ...s, speech: 'silent', lastSpeechEndAt: event.at };
      // Default (auto-resume OFF): music STAYS paused. Nothing else happens.
      if (shouldArmTimer(s, settings)) s = startTimer(s, settings, now, effects);
      break;
    }

    case 'RESUME_TIMER_FIRED': {
      if (event.sessionId !== s.sessionId) break;
      if (!s.resumeTimer || s.resumeTimer.token !== event.token) break; // stale/cancelled
      s = { ...s, resumeTimer: null };
      if (!settings.autoResumeEnabled || s.speech === 'speaking' || s.monitoring !== 'active') break;
      const targets = tabsPausedByExtension(s);
      if (!targets.length) break;
      const guard = deriveGuard(s, settings);
      if (guard.micWarning !== 'none') {
        s = {
          ...s,
          notice: {
            kind: 'held-mic',
            tabIds: targets,
            message:
              guard.micWarning === 'on'
                ? 'Auto-resume held: your meeting microphone is ON.'
                : "Auto-resume held: we couldn't verify your microphone status.",
            at: now,
          },
        };
        break;
      }
      effects.push({ type: 'RESUME_TABS', tabIds: targets, mode: 'auto' });
      break;
    }

    case 'MUSIC_STATE': {
      if (isMonitoring(s) && event.tabId === s.meetingTabId) break; // never control the meeting tab
      const key = String(event.tabId);
      const prev = s.musicTabs[key];
      let pausedBy: MusicTabState['pausedBy'] = prev?.pausedBy ?? null;
      let cancel = false;

      if (event.playing) {
        pausedBy = null;
      } else {
        switch (event.cause) {
          case 'extension':
          case 'guard-speech':
            pausedBy = 'extension';
            break;
          case 'user':
            pausedBy = 'user';
            cancel = true; // a manual pause cancels a pending auto-resume
            break;
          case 'guard-mic':
            pausedBy = 'guard';
            break;
          case 'ended':
            pausedBy = 'ended';
            break;
          case 'snapshot':
            // Was playing, now paused, and we don't know why → assume the user.
            if (prev?.playing || pausedBy === null) pausedBy = 'user';
            break;
        }
      }

      const tab: MusicTabState = {
        tabId: event.tabId,
        site: event.site,
        title: event.title,
        playing: event.playing,
        pausedBy: event.playing ? null : pausedBy,
        controllable: event.controllable,
        lastChangeAt: prev && prev.playing === event.playing && prev.pausedBy === pausedBy ? prev.lastChangeAt : now,
      };
      s = { ...s, musicTabs: { ...s.musicTabs, [key]: tab } };
      if (event.playing) s = removeFromNotice(s, event.tabId);
      if (cancel) s = cancelTimer(s, effects);
      // Race: SPEECH_END may have been processed before the report of OUR pause
      // arrived. Only our own pauses may arm the countdown — never a user action.
      if (!event.playing && pausedBy === 'extension' && shouldArmTimer(s, settings)) {
        s = startTimer(s, settings, now, effects);
      }
      break;
    }

    case 'MIC_STATE': {
      const info: MeetingTabInfo = {
        tabId: event.tabId,
        platform: event.platform,
        mic: event.mic,
        inCall: event.inCall,
        micDetail: event.detail,
        updatedAt: now,
      };
      s = { ...s, meetingTabs: { ...s.meetingTabs, [String(event.tabId)]: info } };
      break;
    }

    case 'MANUAL_PAUSE': {
      s = cancelTimer(s, effects);
      // "Pause Music" is an explicit user decision: nothing should auto-resume after it.
      const musicTabs = { ...s.musicTabs };
      for (const [k, t] of Object.entries(musicTabs)) {
        if (t.pausedBy === 'extension') musicTabs[k] = { ...t, pausedBy: 'user' };
      }
      s = { ...s, musicTabs };
      const tabIds = musicTabList(s).map((t) => t.tabId);
      if (tabIds.length) effects.push({ type: 'PAUSE_TABS', tabIds, reason: 'user' });
      break;
    }

    case 'MANUAL_RESUME': {
      const guard = deriveGuard(s, settings);
      if (guard.micWarning !== 'none' && !event.confirmedMic) break; // popup must confirm first
      s = cancelTimer(s, effects);
      const targets = manualResumeTargets(s);
      s = { ...s, notice: null };
      if (targets.length) effects.push({ type: 'RESUME_TABS', tabIds: targets, mode: 'manual' });
      break;
    }

    case 'RESUME_RESULTS': {
      const blocked = event.results.filter((r) => r.outcome === 'blocked').map((r) => r.tabId);
      if (blocked.length) {
        s = {
          ...s,
          notice: {
            kind: 'blocked-autoplay',
            tabIds: blocked,
            message:
              event.mode === 'auto'
                ? 'Chrome blocked automatic playback. Open the music tab and press Play.'
                : 'Chrome blocked playback. Open the music tab and press Play.',
            at: now,
          },
        };
      } else if (event.results.length && event.results.every((r) => r.outcome !== 'ok')) {
        // Never pretend a resume worked.
        s = {
          ...s,
          notice: {
            kind: 'resume-failed',
            tabIds: event.results.map((r) => r.tabId),
            message: "PauseMate couldn't resume the music. Open the music tab and press Play.",
            at: now,
          },
        };
      }
      break;
    }

    case 'SETTINGS_CHANGED': {
      if (event.prev.autoResumeEnabled && !event.next.autoResumeEnabled) s = cancelTimer(s, effects);
      if (event.prev.sensitivity !== event.next.sensitivity && isMonitoring(s)) {
        effects.push({ type: 'SET_SENSITIVITY', sensitivity: event.next.sensitivity });
      }
      break;
    }

    case 'DISMISS_NOTICE': {
      s = { ...s, notice: null };
      break;
    }
  }

  return { state: s, effects };
}
