import { describe, expect, it } from 'vitest';
import { decidePlayAttempt, type PlayAttempt } from '../src/lib/music/guard';
import { DEFAULT_GUARD, type GuardState } from '../src/lib/types';

const userPlay: PlayAttempt = { initiatedByExtension: false, micOverride: false, speechOverride: false, audible: true };
const g = (p: Partial<GuardState>): GuardState => ({ ...DEFAULT_GUARD, monitoring: true, ...p });

describe('music-tab play guard', () => {
  it('7. mic ON → the play attempt is held for a warning', () => {
    expect(decidePlayAttempt(g({ micWarning: 'on' }), userPlay)).toBe('block-mic-on');
  });

  it('8. mic OFF → playback allowed', () => {
    expect(decidePlayAttempt(g({ micWarning: 'none' }), userPlay)).toBe('allow');
  });

  it('9. mic UNKNOWN → held with the "could not verify" warning', () => {
    expect(decidePlayAttempt(g({ micWarning: 'unknown' }), userPlay)).toBe('block-mic-unknown');
  });

  it('"Play anyway" allows playback while the same mic warning stands', () => {
    expect(decidePlayAttempt(g({ micWarning: 'on' }), { ...userPlay, micOverride: true })).toBe('allow');
  });

  it('holds user playback while someone is speaking (unless overridden)', () => {
    expect(decidePlayAttempt(g({ speechActive: true }), userPlay)).toBe('block-speech');
    expect(decidePlayAttempt(g({ speechActive: true }), { ...userPlay, speechOverride: true })).toBe('allow');
  });

  it('speech override does not bypass the mic warning', () => {
    expect(decidePlayAttempt(g({ speechActive: true, micWarning: 'on' }), { ...userPlay, speechOverride: true })).toBe(
      'block-mic-on',
    );
  });

  it("never blocks PauseMate's own resumes (already checked by the controller)", () => {
    expect(decidePlayAttempt(g({ micWarning: 'on', speechActive: true }), { ...userPlay, initiatedByExtension: true })).toBe(
      'allow',
    );
  });

  it('ignores muted media such as YouTube hover previews', () => {
    expect(decidePlayAttempt(g({ micWarning: 'on' }), { ...userPlay, audible: false })).toBe('allow');
  });

  it('no meeting → no interference', () => {
    expect(decidePlayAttempt(DEFAULT_GUARD, userPlay)).toBe('allow');
  });
});
