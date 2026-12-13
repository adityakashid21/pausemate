import { describe, expect, it } from 'vitest';
import { deriveGuard, manualResumeTargets } from '../src/lib/controller/machine';
import { Harness } from './helpers';

const YT = 1;
const SPOTIFY = 2;
const MEETING = 99;

describe('speech → pause (core feature)', () => {
  it('1. speech start immediately pauses playing music', () => {
    const h = new Harness();
    h.addMusicTab(YT, true);
    h.startMonitoring(MEETING);
    h.effects = [];

    h.speechStart();

    // The very first effect of SPEECH_START is the pause command — no timers, no delay.
    expect(h.effects[0]).toEqual({ type: 'PAUSE_TABS', tabIds: [YT], reason: 'speech' });
    expect(h.playing(YT)).toBe(false);
    expect(h.state.musicTabs[YT]!.pausedBy).toBe('extension');
    expect(h.state.speech).toBe('speaking');
  });

  it('pauses multiple playing music tabs', () => {
    const h = new Harness();
    h.addMusicTab(YT, true);
    h.addMusicTab(SPOTIFY, true);
    h.startMonitoring();
    h.speechStart();
    expect(h.playing(YT)).toBe(false);
    expect(h.playing(SPOTIFY)).toBe(false);
  });

  it('ignores speech events while not monitoring or from a stale session', () => {
    const h = new Harness();
    h.addMusicTab(YT, true);
    h.speechStart(); // not monitoring
    expect(h.playing(YT)).toBe(true);

    h.startMonitoring();
    h.send({ type: 'SPEECH_START', sessionId: h.state.sessionId - 1, at: h.now }); // stale
    expect(h.playing(YT)).toBe(true);
  });

  it('never pauses the meeting tab itself, even if it was registered as a music tab', () => {
    const h = new Harness();
    h.addMusicTab(MEETING, true); // e.g. user let PauseMate control this site earlier
    h.addMusicTab(YT, true);
    h.startMonitoring(MEETING);
    h.musicReport(MEETING, true, 'user'); // late report from the meeting tab is ignored
    h.effects = [];
    h.speechStart();
    expect(h.effects[0]).toEqual({ type: 'PAUSE_TABS', tabIds: [YT], reason: 'speech' });
    expect(h.playing(MEETING)).toBe(true);
  });

  it('does not allow two monitoring sessions at once', () => {
    const h = new Harness();
    h.startMonitoring(10);
    const sid = h.state.sessionId;
    h.effects = [];
    h.send({ type: 'MONITORING_REQUESTED', tabId: 11, platform: 'zoom' });
    expect(h.effectTypes()).not.toContain('START_CAPTURE');
    expect(h.state.meetingTabId).toBe(10);
    expect(h.state.sessionId).toBe(sid);
    expect(h.state.error).toMatch(/already monitoring/i);
  });
});

describe('manual resume is the default', () => {
  it('2. speech end with auto-resume disabled: music stays paused', () => {
    const h = new Harness({ autoResumeEnabled: false });
    h.addMusicTab(YT, true);
    h.startMonitoring();
    h.speechStart();
    h.effects = [];
    h.speechEnd();
    h.advance(60_000);

    expect(h.effectTypes()).not.toContain('START_TIMER');
    expect(h.effectTypes()).not.toContain('RESUME_TABS');
    expect(h.playing(YT)).toBe(false);
    expect(h.state.speech).toBe('silent');
  });

  it('user can resume manually by pressing Play in the page', () => {
    const h = new Harness();
    h.addMusicTab(YT, true);
    h.startMonitoring();
    h.speechStart();
    h.speechEnd();
    h.userPlays(YT);
    expect(h.playing(YT)).toBe(true);
    expect(h.state.musicTabs[YT]!.pausedBy).toBeNull();
  });

  it('popup "Resume Music" resumes what PauseMate paused', () => {
    const h = new Harness({ micWarningEnabled: false });
    h.addMusicTab(YT, true);
    h.addMusicTab(SPOTIFY, false); // user had this paused
    h.startMonitoring();
    h.speechStart();
    h.speechEnd();
    h.send({ type: 'MANUAL_RESUME', confirmedMic: false });
    expect(h.playing(YT)).toBe(true);
    expect(h.playing(SPOTIFY)).toBe(false);
  });
});

describe('optional automatic resume', () => {
  it('3. speech end with auto-resume enabled: resumes after the configured delay', () => {
    const h = new Harness({ autoResumeEnabled: true, autoResumeDelaySec: 2, micWarningEnabled: false });
    h.addMusicTab(YT, true);
    h.startMonitoring();
    h.speechStart();
    h.speechEnd();

    expect(h.state.resumeTimer).not.toBeNull();
    h.advance(1999);
    expect(h.playing(YT)).toBe(false);
    h.advance(1);
    expect(h.playing(YT)).toBe(true);
    expect(h.state.resumeTimer).toBeNull();
  });

  it.each([1, 3, 5, 10] as const)('honours a %ds silence delay', (sec) => {
    const h = new Harness({ autoResumeEnabled: true, autoResumeDelaySec: sec, micWarningEnabled: false });
    h.addMusicTab(YT, true);
    h.startMonitoring();
    h.speechStart();
    h.speechEnd();
    h.advance(sec * 1000 - 1);
    expect(h.playing(YT)).toBe(false);
    h.advance(1);
    expect(h.playing(YT)).toBe(true);
  });

  it('4. new speech during the countdown cancels the resume, and a fresh countdown follows', () => {
    const h = new Harness({ autoResumeEnabled: true, autoResumeDelaySec: 2, micWarningEnabled: false });
    h.addMusicTab(YT, true);
    h.startMonitoring();
    h.speechStart();
    h.speechEnd();
    const firstToken = h.state.resumeTimer!.token;

    h.advance(1500);
    h.speechStart(); // someone speaks again
    expect(h.effects).toContainEqual({ type: 'CANCEL_TIMER', token: firstToken });
    expect(h.state.resumeTimer).toBeNull();

    h.advance(5000); // long speech — old timer must never fire
    expect(h.playing(YT)).toBe(false);

    h.speechEnd(); // fresh countdown
    expect(h.state.resumeTimer!.token).not.toBe(firstToken);
    h.advance(1999);
    expect(h.playing(YT)).toBe(false);
    h.advance(1);
    expect(h.playing(YT)).toBe(true);
  });

  it('a stale timer firing (e.g. late message) is ignored', () => {
    const h = new Harness({ autoResumeEnabled: true, micWarningEnabled: false });
    h.addMusicTab(YT, true);
    h.startMonitoring();
    h.speechStart();
    h.speechEnd();
    const token = h.state.resumeTimer!.token;
    h.speechStart();
    h.send({ type: 'RESUME_TIMER_FIRED', sessionId: h.state.sessionId, token });
    expect(h.playing(YT)).toBe(false);
  });

  it('5. a manual user pause cancels a pending resume and is never overridden', () => {
    const h = new Harness({ autoResumeEnabled: true, autoResumeDelaySec: 2, micWarningEnabled: false });
    h.addMusicTab(YT, true);
    h.startMonitoring();
    h.speechStart();
    h.speechEnd();
    // During the countdown the user plays, then pauses the music themselves.
    h.userPlays(YT);
    h.userPauses(YT);
    expect(h.state.resumeTimer).toBeNull();
    expect(h.state.musicTabs[YT]!.pausedBy).toBe('user');

    h.advance(30_000);
    h.speechStart();
    h.speechEnd();
    h.advance(30_000);
    expect(h.playing(YT)).toBe(false);
  });

  it('popup "Pause Music" counts as a user pause and cancels the countdown', () => {
    const h = new Harness({ autoResumeEnabled: true, micWarningEnabled: false });
    h.addMusicTab(YT, true);
    h.addMusicTab(SPOTIFY, true);
    h.startMonitoring();
    h.speechStart();
    h.speechEnd();
    h.userPlays(SPOTIFY); // user restarts Spotify during countdown
    h.send({ type: 'MANUAL_PAUSE' });
    expect(h.state.resumeTimer).toBeNull();
    expect(h.state.musicTabs[SPOTIFY]!.pausedBy).toBe('user');
    h.advance(10_000);
    expect(h.playing(SPOTIFY)).toBe(false);
    expect(h.playing(YT)).toBe(false); // was paused by PauseMate, but the user said "pause"
    h.speechStart();
    h.speechEnd();
    h.advance(10_000);
    expect(h.playing(YT)).toBe(false);
  });

  it('a user pause in one tab does not let the countdown re-arm for another', () => {
    const h = new Harness({ autoResumeEnabled: true, micWarningEnabled: false });
    h.addMusicTab(YT, true);
    h.addMusicTab(SPOTIFY, true);
    h.startMonitoring();
    h.speechStart();
    h.speechEnd();
    h.userPlays(SPOTIFY);
    h.userPauses(SPOTIFY);
    expect(h.state.resumeTimer).toBeNull();
    h.advance(10_000);
    expect(h.playing(YT)).toBe(false);
    expect(h.playing(SPOTIFY)).toBe(false);
  });

  it('6. music already paused before speech is never resumed', () => {
    const h = new Harness({ autoResumeEnabled: true, micWarningEnabled: false });
    h.addMusicTab(YT, true);
    h.addMusicTab(SPOTIFY, false); // paused by the user before the meeting spoke
    h.userPauses(SPOTIFY);
    h.startMonitoring();
    h.speechStart();
    h.speechEnd();
    h.advance(10_000);

    expect(h.playing(YT)).toBe(true);
    expect(h.playing(SPOTIFY)).toBe(false);
    // And it was never even targeted by a resume.
    const resumed = h.effects.filter((e) => e.type === 'RESUME_TABS').flatMap((e) => (e as { tabIds: number[] }).tabIds);
    expect(resumed).not.toContain(SPOTIFY);
  });

  it('nothing to resume when nothing was playing', () => {
    const h = new Harness({ autoResumeEnabled: true, micWarningEnabled: false });
    h.addMusicTab(YT, false);
    h.startMonitoring();
    h.speechStart();
    h.speechEnd();
    expect(h.state.resumeTimer).toBeNull();
    expect(h.effectTypes()).not.toContain('RESUME_TABS');
  });

  it('handles the pause report arriving after SPEECH_END (very short speech)', () => {
    const h = new Harness({ autoResumeEnabled: true, micWarningEnabled: false });
    h.tabs.set(YT, { playing: true });
    h.musicReport(YT, true, 'snapshot');
    h.startMonitoring();
    // Simulate ordering: speech start + end processed before the tab reports its pause.
    h.send({ type: 'SPEECH_START', sessionId: h.state.sessionId, at: h.now });
    // (Harness already applied PAUSE_TABS synchronously; rewind that to model the race.)
    h.state = { ...h.state, musicTabs: { ...h.state.musicTabs, [YT]: { ...h.state.musicTabs[YT]!, playing: true, pausedBy: null } } };
    h.speechEnd();
    expect(h.state.resumeTimer).toBeNull();
    h.musicReport(YT, false, 'extension'); // late report
    expect(h.state.resumeTimer).not.toBeNull();
    h.advance(2000);
    expect(h.state.musicTabs[YT]!.playing).toBe(true);
  });

  it('a resume that fails for another reason is reported, not hidden', () => {
    const h = new Harness();
    h.addMusicTab(YT, false);
    h.send({ type: 'RESUME_RESULTS', mode: 'manual', results: [{ tabId: YT, outcome: 'no-media' }] });
    expect(h.state.notice?.kind).toBe('resume-failed');
    h.send({ type: 'RESUME_RESULTS', mode: 'manual', results: [{ tabId: YT, outcome: 'ok' }] });
    expect(h.state.notice?.kind).toBe('resume-failed'); // success doesn't create a new notice
  });

  it('turning auto-resume off cancels a pending countdown', () => {
    const h = new Harness({ autoResumeEnabled: true, micWarningEnabled: false });
    h.addMusicTab(YT, true);
    h.startMonitoring();
    h.speechStart();
    h.speechEnd();
    const prev = h.settings;
    h.settings = { ...prev, autoResumeEnabled: false };
    h.send({ type: 'SETTINGS_CHANGED', prev, next: h.settings });
    expect(h.state.resumeTimer).toBeNull();
    h.advance(10_000);
    expect(h.playing(YT)).toBe(false);
  });

  it('reports blocked autoplay honestly instead of claiming success', () => {
    const h = new Harness({ autoResumeEnabled: true, micWarningEnabled: false });
    h.addMusicTab(YT, true);
    h.startMonitoring();
    h.speechStart();
    h.send({ type: 'RESUME_RESULTS', mode: 'auto', results: [{ tabId: YT, outcome: 'blocked' }] });
    expect(h.state.notice?.kind).toBe('blocked-autoplay');
    expect(h.state.notice?.tabIds).toEqual([YT]);
    // Still marked as paused by PauseMate so "Resume Music" can retry.
    expect(h.state.musicTabs[YT]!.pausedBy).toBe('extension');
    // When the user presses Play themselves, the notice clears.
    h.userPlays(YT);
    expect(h.state.notice).toBeNull();
  });
});

describe('microphone safety', () => {
  function inMeeting(mic: 'on' | 'off' | 'unknown', settings = {}) {
    const h = new Harness(settings);
    h.startMonitoring(MEETING);
    h.send({ type: 'MIC_STATE', tabId: MEETING, platform: 'google-meet', mic, inCall: true, detail: '' });
    return h;
  }

  it('7. mic ON: playback warning applies', () => {
    const h = inMeeting('on');
    expect(deriveGuard(h.state, h.settings).micWarning).toBe('on');
  });

  it('8. mic OFF: playback is allowed', () => {
    const h = inMeeting('off');
    expect(deriveGuard(h.state, h.settings).micWarning).toBe('none');
  });

  it('9. mic UNKNOWN: warning applies (never shown as OFF)', () => {
    const h = inMeeting('unknown');
    expect(deriveGuard(h.state, h.settings).micWarning).toBe('unknown');
  });

  it('monitoring a tab that has not reported a mic state counts as UNKNOWN', () => {
    const h = new Harness();
    h.startMonitoring(MEETING);
    expect(deriveGuard(h.state, h.settings).micWarning).toBe('unknown');
  });

  it('warning toggle off disables the warning', () => {
    const h = inMeeting('on', { micWarningEnabled: false });
    expect(deriveGuard(h.state, h.settings).micWarning).toBe('none');
  });

  it('applies to an unmonitored meeting that is in a call, not to a lobby', () => {
    const h = new Harness();
    h.send({ type: 'MIC_STATE', tabId: 5, platform: 'zoom', mic: 'on', inCall: false, detail: '' });
    expect(deriveGuard(h.state, h.settings).micWarning).toBe('none');
    h.send({ type: 'MIC_STATE', tabId: 5, platform: 'zoom', mic: 'on', inCall: true, detail: '' });
    expect(deriveGuard(h.state, h.settings).micWarning).toBe('on');
  });

  it('auto-resume is held (not performed) while the mic is ON', () => {
    const h = inMeeting('on', { autoResumeEnabled: true });
    h.addMusicTab(YT, true);
    h.speechStart();
    h.speechEnd();
    h.advance(2000);
    expect(h.playing(YT)).toBe(false);
    expect(h.state.notice?.kind).toBe('held-mic');
  });

  it('popup resume requires confirmation while the mic is ON', () => {
    const h = inMeeting('on');
    h.addMusicTab(YT, true);
    h.speechStart();
    h.speechEnd();
    h.send({ type: 'MANUAL_RESUME', confirmedMic: false });
    expect(h.playing(YT)).toBe(false);
    h.send({ type: 'MANUAL_RESUME', confirmedMic: true });
    expect(h.playing(YT)).toBe(true);
  });

  it('a play attempt held by the mic guard is never auto-resumed', () => {
    const h = inMeeting('on', { autoResumeEnabled: true });
    h.addMusicTab(YT, false);
    h.musicReport(YT, false, 'guard-mic');
    expect(h.state.musicTabs[YT]!.pausedBy).toBe('guard');
    expect(manualResumeTargets(h.state)).toEqual([YT]); // explicit popup resume still possible
  });

  it('speech guard: user play during speech is held and resumed after speech when auto-resume is on', () => {
    const h = inMeeting('off', { autoResumeEnabled: true });
    h.addMusicTab(YT, false);
    h.speechStart();
    expect(deriveGuard(h.state, h.settings).speechActive).toBe(true);
    h.musicReport(YT, false, 'guard-speech'); // music tab held the user's Play
    h.speechEnd();
    h.advance(2000);
    expect(h.playing(YT)).toBe(true);
  });
});

describe('cleanup', () => {
  it('10. stop monitoring cleans up capture and timers', () => {
    const h = new Harness({ autoResumeEnabled: true, micWarningEnabled: false });
    h.addMusicTab(YT, true);
    h.startMonitoring();
    expect(h.captureRunning).toBe(true);
    h.speechStart();
    h.speechEnd();
    const token = h.state.resumeTimer!.token;

    h.send({ type: 'STOP_REQUESTED' });

    expect(h.effects).toContainEqual({ type: 'CANCEL_TIMER', token });
    expect(h.effectTypes()).toContain('STOP_CAPTURE');
    expect(h.captureRunning).toBe(false);
    expect(h.state.monitoring).toBe('stopped');
    expect(h.state.resumeTimer).toBeNull();
    expect(h.state.speech).toBe('silent');
    expect(h.state.meetingTabId).toBeNull();
    h.advance(10_000);
    expect(h.playing(YT)).toBe(false); // stopping never resumes music
  });

  it('closing the meeting tab ends the session', () => {
    const h = new Harness();
    h.startMonitoring(MEETING);
    h.send({ type: 'TAB_GONE', tabId: MEETING });
    expect(h.state.monitoring).toBe('stopped');
    expect(h.captureRunning).toBe(false);
  });

  it('closing a music tab removes it and cancels a countdown with nothing left to resume', () => {
    const h = new Harness({ autoResumeEnabled: true, micWarningEnabled: false });
    h.addMusicTab(YT, true);
    h.startMonitoring();
    h.speechStart();
    h.speechEnd();
    h.send({ type: 'TAB_GONE', tabId: YT });
    expect(h.state.musicTabs[YT]).toBeUndefined();
    expect(h.state.resumeTimer).toBeNull();
  });

  it('capture failure or loss stops the session with an error', () => {
    const h = new Harness();
    h.send({ type: 'MONITORING_REQUESTED', tabId: MEETING, platform: 'google-meet' });
    h.send({ type: 'CAPTURE_FAILED', sessionId: h.state.sessionId, error: 'boom' });
    expect(h.state.monitoring).toBe('error');
    expect(h.state.error).toBe('boom');
    expect(h.captureRunning).toBe(false);

    h.startMonitoring(MEETING); // can start again after an error
    expect(h.state.monitoring).toBe('active');
    h.send({ type: 'OFFSCREEN_LOST' });
    expect(h.state.monitoring).toBe('error');
  });
});
