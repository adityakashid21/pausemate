/**
 * Shared domain types for PauseMate. Everything that crosses a process boundary
 * (service worker ↔ offscreen ↔ content scripts ↔ popup) is described here.
 */

export type MeetingPlatformId =
  | 'google-meet'
  | 'zoom'
  | 'teams'
  // optional sites (user enables them in Settings → More sites)
  | 'webex'
  | 'jitsi'
  | 'discord'
  | 'slack'
  | 'unknown';
export type MusicSiteId =
  | 'youtube'
  | 'youtube-music'
  | 'spotify'
  // optional sites
  | 'soundcloud'
  | 'apple-music'
  | 'amazon-music'
  | 'deezer'
  | 'generic';

/** Microphone state as reported by a meeting adapter. Never guessed. */
export type MicState = 'on' | 'off' | 'unknown';

export type Sensitivity = 'low' | 'balanced' | 'high';

export interface Settings {
  /** Default OFF: music stays paused after speech ends until the user presses Play. */
  autoResumeEnabled: boolean;
  /** Silence countdown before auto-resume (seconds). */
  autoResumeDelaySec: AutoResumeDelay;
  /** Warn before music plays while the meeting microphone is ON / unverifiable. */
  micWarningEnabled: boolean;
  /** Speech detection sensitivity (maps to Silero thresholds). */
  sensitivity: Sensitivity;
  /** Keyboard shortcut (default Alt+Shift+P) starts/stops monitoring on the current tab. */
  shortcutEnabled: boolean;
  /** Show a small reminder in the meeting page when you join a call without monitoring. */
  meetingReminderEnabled: boolean;
}

export const AUTO_RESUME_DELAYS = [1, 2, 3, 5, 10] as const;
export type AutoResumeDelay = (typeof AUTO_RESUME_DELAYS)[number];

export const DEFAULT_SETTINGS: Settings = {
  autoResumeEnabled: false,
  autoResumeDelaySec: 2,
  micWarningEnabled: true,
  sensitivity: 'balanced',
  shortcutEnabled: true,
  meetingReminderEnabled: true,
};

export type MonitoringStatus = 'stopped' | 'starting' | 'active' | 'error';
export type SpeechStatus = 'speaking' | 'silent';

/**
 * Why a music tab is paused. This is the "playback intent" record that stops
 * PauseMate from overriding the user.
 *  - extension: PauseMate paused it because of speech → eligible for auto-resume
 *  - user:      the user paused it (in the page or via the popup) → never auto-resumed
 *  - guard:     a play attempt was held by the microphone warning → never auto-resumed
 *  - ended:     media finished on its own
 */
export type PauseReason = 'extension' | 'user' | 'guard' | 'ended';

export interface MusicTabState {
  tabId: number;
  site: MusicSiteId;
  title: string;
  playing: boolean;
  /** Set when not playing and we know why. null when playing or unknown. */
  pausedBy: PauseReason | null;
  /** False when the adapter found no controllable media on the page. */
  controllable: boolean;
  lastChangeAt: number;
}

export interface MeetingTabInfo {
  tabId: number;
  platform: MeetingPlatformId;
  mic: MicState;
  /** True when the adapter believes the user is inside a call (not lobby/home). */
  inCall: boolean;
  /** Human-readable detail on how the mic state was determined. */
  micDetail: string;
  updatedAt: number;
}

export interface ResumeNotice {
  kind: 'blocked-autoplay' | 'held-mic' | 'resume-failed';
  tabIds: number[];
  message: string;
  at: number;
}

export interface ControllerState {
  monitoring: MonitoringStatus;
  /** Increments every time monitoring starts — stale offscreen/timer messages are ignored. */
  sessionId: number;
  meetingTabId: number | null;
  meetingPlatform: MeetingPlatformId;
  speech: SpeechStatus;
  lastSpeechStartAt: number | null;
  lastSpeechEndAt: number | null;
  /** Pending auto-resume countdown. The timer itself lives in the offscreen document. */
  resumeTimer: { token: number; deadline: number } | null;
  nextTimerToken: number;
  musicTabs: Record<string, MusicTabState>;
  meetingTabs: Record<string, MeetingTabInfo>;
  notice: ResumeNotice | null;
  error: string | null;
}

export const INITIAL_STATE: ControllerState = {
  monitoring: 'stopped',
  sessionId: 0,
  meetingTabId: null,
  meetingPlatform: 'unknown',
  speech: 'silent',
  lastSpeechStartAt: null,
  lastSpeechEndAt: null,
  resumeTimer: null,
  nextTimerToken: 1,
  musicTabs: {},
  meetingTabs: {},
  notice: null,
  error: null,
};

/**
 * What a music tab needs to know to make instant, synchronous decisions when
 * the user presses Play (no round-trip to the service worker).
 */
export interface GuardState {
  monitoring: boolean;
  speechActive: boolean;
  /** 'none' = no warning needed; 'on' = mic is ON; 'unknown' = could not verify. */
  micWarning: 'none' | 'on' | 'unknown';
  platformName: string;
}

export const DEFAULT_GUARD: GuardState = {
  monitoring: false,
  speechActive: false,
  micWarning: 'none',
  platformName: '',
};

/** Why the music tab's playing state changed. */
export type MusicChangeCause =
  | 'user' // the page/user started or stopped playback
  | 'extension' // PauseMate paused/resumed it
  | 'guard-speech' // user play attempt paused because someone is speaking
  | 'guard-mic' // user play attempt held by the microphone warning
  | 'ended'
  | 'snapshot'; // periodic/initial state report

export type PlayOutcome = 'ok' | 'blocked' | 'no-media' | 'error';
