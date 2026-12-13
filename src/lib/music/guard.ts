import type { GuardState } from '../types';

export type PlayDecision = 'allow' | 'block-speech' | 'block-mic-on' | 'block-mic-unknown';

export interface PlayAttempt {
  /** PauseMate itself started this playback (auto/manual resume). */
  initiatedByExtension: boolean;
  /** User chose "Play anyway" for the current mic warning (reset when the mic state changes). */
  micOverride: boolean;
  /** User chose "Play anyway" during the current speech segment (reset when speech ends). */
  speechOverride: boolean;
  /** Element is producing sound (not muted, volume > 0). Muted previews are ignored. */
  audible: boolean;
}

/**
 * Decide what to do the instant a media element starts playing in a music tab.
 * Pure and synchronous: it must run inside the 'play' event handler.
 *
 *  - Our own resumes were already checked by the controller → allow.
 *  - Explicit "Play anyway" → allow.
 *  - Silent media (muted hover previews) → allow, it cannot leak into the meeting.
 *  - Someone is speaking in the meeting → hold until speech ends.
 *  - Meeting mic ON → hold and ask. Mic UNKNOWN → hold and ask (never assume OFF).
 */
export function decidePlayAttempt(guard: GuardState, attempt: PlayAttempt): PlayDecision {
  if (attempt.initiatedByExtension || !attempt.audible) return 'allow';
  if (guard.speechActive && !attempt.speechOverride) return 'block-speech';
  if (attempt.micOverride) return 'allow';
  if (guard.micWarning === 'on') return 'block-mic-on';
  if (guard.micWarning === 'unknown') return 'block-mic-unknown';
  return 'allow';
}

export const MIC_ON_WARNING =
  'Your meeting microphone is currently ON. People in the meeting may hear your music. Do you want to play it anyway?';
export const MIC_UNKNOWN_WARNING =
  "We couldn't verify your microphone status. Please check your meeting microphone before playing music.";
export const SPEECH_HOLD_MESSAGE = 'Someone is speaking in your meeting, so PauseMate kept your music paused.';
