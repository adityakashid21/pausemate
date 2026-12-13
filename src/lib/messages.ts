/**
 * Typed message contracts. Every runtime message has a `type` discriminator and
 * a `target` so each context only handles messages addressed to it.
 */
import type {
  GuardState,
  MeetingPlatformId,
  MicState,
  MusicChangeCause,
  MusicSiteId,
  PlayOutcome,
  Sensitivity,
} from './types';

// ─── popup / options → background ──────────────────────────────────────────
export type PopupToBackground =
  | { target: 'background'; type: 'START_MONITORING'; tabId: number }
  | { target: 'background'; type: 'STOP_MONITORING' }
  | { target: 'background'; type: 'PAUSE_MUSIC' }
  | { target: 'background'; type: 'RESUME_MUSIC'; confirmedMic?: boolean }
  | { target: 'background'; type: 'FOCUS_TAB'; tabId: number }
  | { target: 'background'; type: 'CONTROL_TAB'; tabId: number }
  | { target: 'background'; type: 'DISMISS_NOTICE' };

// ─── offscreen → background ────────────────────────────────────────────────
export type OffscreenToBackground =
  | { target: 'background'; type: 'OFFSCREEN_READY' }
  | { target: 'background'; type: 'CAPTURE_STARTED'; sessionId: number }
  | { target: 'background'; type: 'CAPTURE_FAILED'; sessionId: number; error: string }
  | { target: 'background'; type: 'CAPTURE_ENDED'; sessionId: number; reason: string }
  | { target: 'background'; type: 'SPEECH_START'; sessionId: number; at: number }
  | { target: 'background'; type: 'SPEECH_END'; sessionId: number; at: number; misfire: boolean }
  | { target: 'background'; type: 'RESUME_TIMER_FIRED'; sessionId: number; token: number }
  | { target: 'background'; type: 'KEEPALIVE'; sessionId: number };

// ─── background → offscreen ────────────────────────────────────────────────
export type BackgroundToOffscreen =
  | {
      target: 'offscreen';
      type: 'START_CAPTURE';
      sessionId: number;
      streamId: string;
      sensitivity: Sensitivity;
    }
  | { target: 'offscreen'; type: 'STOP_CAPTURE' }
  | { target: 'offscreen'; type: 'SET_SENSITIVITY'; sensitivity: Sensitivity }
  | { target: 'offscreen'; type: 'START_RESUME_TIMER'; sessionId: number; token: number; delayMs: number }
  | { target: 'offscreen'; type: 'CANCEL_RESUME_TIMER'; token: number }
  | { target: 'offscreen'; type: 'PING' };

export interface OffscreenStatus {
  capturing: boolean;
  sessionId: number | null;
}

// ─── meeting content script → background ───────────────────────────────────
export type MeetingToBackground = {
  target: 'background';
  type: 'MIC_STATE';
  platform: MeetingPlatformId;
  mic: MicState;
  inCall: boolean;
  detail: string;
  /** This frame contains the mic control (sub-frame reports win over a control-less top frame). */
  hasControl?: boolean;
};

// ─── background → meeting content script ───────────────────────────────────
export type BackgroundToMeeting = {
  target: 'meeting';
  type: 'SHOW_REMINDER';
  /** The current keyboard shortcut, e.g. "Alt+Shift+P", or '' if none. */
  shortcut: string;
};

// ─── music content script → background ─────────────────────────────────────
export type MusicToBackground =
  | {
      target: 'background';
      type: 'MUSIC_HELLO';
      site: MusicSiteId;
      title: string;
      playing: boolean;
      controllable: boolean;
    }
  | {
      target: 'background';
      type: 'MUSIC_STATE';
      site: MusicSiteId;
      title: string;
      playing: boolean;
      controllable: boolean;
      cause: MusicChangeCause;
    };

// ─── background → music content script ─────────────────────────────────────
export type BackgroundToMusic =
  | { target: 'music'; type: 'PAUSE_FOR_SPEECH' }
  | { target: 'music'; type: 'PAUSE_BY_USER' }
  | { target: 'music'; type: 'RESUME'; mode: 'auto' | 'manual' }
  | { target: 'music'; type: 'GUARD'; guard: GuardState }
  | { target: 'music'; type: 'GET_STATE' }
  | { target: 'music'; type: 'SHOW_TOAST'; text: string };

export interface PauseResponse {
  paused: boolean;
}
export interface ResumeResponse {
  outcome: PlayOutcome;
}

export type BackgroundMessage =
  | PopupToBackground
  | OffscreenToBackground
  | MeetingToBackground
  | MusicToBackground;

export function isBackgroundMessage(msg: unknown): msg is BackgroundMessage {
  return (
    typeof msg === 'object' &&
    msg !== null &&
    (msg as { target?: unknown }).target === 'background' &&
    typeof (msg as { type?: unknown }).type === 'string'
  );
}

// ─── MAIN-world media engine ↔ isolated bridge (window CustomEvents) ───────
/**
 * The media engine runs in the page's MAIN world so it can see media elements
 * that are never attached to the DOM (Spotify does this). It talks to the
 * isolated-world bridge through CustomEvents carrying JSON strings.
 */
export const ENGINE_TO_BRIDGE_EVENT = 'pausemate:engine';
export const BRIDGE_TO_ENGINE_EVENT = 'pausemate:bridge';

export type BridgeToEngine =
  | { kind: 'command'; id: number; command: 'pause-for-speech' | 'pause-by-user' | 'get-state' }
  | { kind: 'command'; id: number; command: 'resume'; mode: 'auto' | 'manual' | 'play-anyway' }
  | { kind: 'guard'; guard: GuardState };

export type EngineToBridge =
  | { kind: 'ready'; site: MusicSiteId }
  | {
      kind: 'reply';
      id: number;
      paused?: boolean;
      outcome?: PlayOutcome;
      playing: boolean;
      controllable: boolean;
    }
  | { kind: 'state'; playing: boolean; controllable: boolean; cause: MusicChangeCause; title: string }
  | { kind: 'blocked-play'; reason: 'mic-on' | 'mic-unknown' | 'speech' };
