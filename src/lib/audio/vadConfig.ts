import type { Sensitivity } from '../types';

/**
 * Silero VAD tuning.
 *
 * We use the v5 model: 512-sample frames at 16 kHz = 32 ms per decision, which
 * is 3× finer than the legacy model (96 ms). `onSpeechStart` fires on the FIRST
 * frame whose speech probability reaches `positiveSpeechThreshold`, so the pause
 * command goes out after a single frame of confident speech — no waiting for
 * the utterance to finish and no artificial delay.
 *
 * Library defaults (0.3 / 0.25) are tuned for push-to-talk mic input and
 * trigger on keyboard noise and breathing. Meeting audio is already noise-
 * suppressed by the meeting platform, so we can demand higher confidence to
 * cut false pauses while keeping first-frame reaction time.
 */
export interface VadTuning {
  positiveSpeechThreshold: number;
  negativeSpeechThreshold: number;
  /** Silence needed before SPEECH_END fires (starts the auto-resume countdown). */
  redemptionMs: number;
  /** Segments shorter than this are reported as misfires (we still treat them as speech end). */
  minSpeechMs: number;
  preSpeechPadMs: number;
}

const BASE = { redemptionMs: 600, minSpeechMs: 250, preSpeechPadMs: 64 };

export const VAD_TUNING: Record<Sensitivity, VadTuning> = {
  // Fewer false pauses; may miss very quiet speakers.
  low: { positiveSpeechThreshold: 0.8, negativeSpeechThreshold: 0.6, ...BASE },
  // Recommended default.
  balanced: { positiveSpeechThreshold: 0.65, negativeSpeechThreshold: 0.45, ...BASE },
  // Reacts to quieter / more distant speech; more false pauses.
  high: { positiveSpeechThreshold: 0.5, negativeSpeechThreshold: 0.35, ...BASE },
};

export const VAD_MODEL = 'v5' as const;
export const VAD_FRAME_MS = 32;
