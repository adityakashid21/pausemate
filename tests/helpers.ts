import { reduce, type ControllerEffect, type ControllerEvent } from '../src/lib/controller/machine';
import { DEFAULT_SETTINGS, INITIAL_STATE, type ControllerState, type MusicChangeCause, type Settings } from '../src/lib/types';

/**
 * Small harness that drives the pure state machine like the service worker
 * does, records every effect, and simulates music tabs + the offscreen timer.
 */
export class Harness {
  state: ControllerState = structuredClone(INITIAL_STATE);
  settings: Settings = { ...DEFAULT_SETTINGS };
  now = 1_000_000;
  effects: ControllerEffect[] = [];
  /** Simulated real playback state of each music tab (what the page knows). */
  tabs = new Map<number, { playing: boolean }>();
  captureRunning = false;
  /** Pending offscreen timers by token. */
  timers = new Map<number, { fireAt: number; sessionId: number }>();

  constructor(settings: Partial<Settings> = {}) {
    this.settings = { ...this.settings, ...settings };
  }

  send(event: ControllerEvent) {
    const r = reduce(this.state, event, this.settings, this.now);
    this.state = r.state;
    this.effects.push(...r.effects);
    for (const e of r.effects) this.apply(e);
    return r;
  }

  /** Simulates the effect executor + content scripts. */
  private apply(e: ControllerEffect) {
    switch (e.type) {
      case 'START_CAPTURE':
        this.captureRunning = true;
        break;
      case 'STOP_CAPTURE':
        this.captureRunning = false;
        this.timers.clear();
        break;
      case 'START_TIMER':
        this.timers.set(e.token, { fireAt: this.now + e.delayMs, sessionId: e.sessionId });
        break;
      case 'CANCEL_TIMER':
        this.timers.delete(e.token);
        break;
      case 'PAUSE_TABS':
        // Content scripts pause only what is actually playing and report it.
        for (const tabId of e.tabIds) {
          const t = this.tabs.get(tabId);
          if (t?.playing) {
            t.playing = false;
            this.musicReport(tabId, false, e.reason === 'speech' ? 'extension' : 'user');
          }
        }
        break;
      case 'RESUME_TABS':
        for (const tabId of e.tabIds) {
          const t = this.tabs.get(tabId);
          if (t && !t.playing) {
            t.playing = true;
            this.musicReport(tabId, true, 'extension');
          }
        }
        this.send({
          type: 'RESUME_RESULTS',
          mode: e.mode,
          results: e.tabIds.map((tabId) => ({ tabId, outcome: 'ok' })),
        });
        break;
      case 'SET_SENSITIVITY':
        break;
    }
  }

  musicReport(tabId: number, playing: boolean, cause: MusicChangeCause) {
    this.send({ type: 'MUSIC_STATE', tabId, site: 'youtube', title: `Tab ${tabId}`, playing, controllable: true, cause });
  }

  addMusicTab(tabId: number, playing: boolean) {
    this.tabs.set(tabId, { playing });
    this.musicReport(tabId, playing, 'snapshot');
  }

  userPlays(tabId: number, cause: 'user' = 'user') {
    this.tabs.get(tabId)!.playing = true;
    this.musicReport(tabId, true, cause);
  }

  userPauses(tabId: number) {
    this.tabs.get(tabId)!.playing = false;
    this.musicReport(tabId, false, 'user');
  }

  startMonitoring(tabId = 99) {
    this.send({ type: 'MONITORING_REQUESTED', tabId, platform: 'google-meet' });
    this.send({ type: 'CAPTURE_STARTED', sessionId: this.state.sessionId });
  }

  speechStart() {
    this.send({ type: 'SPEECH_START', sessionId: this.state.sessionId, at: this.now });
  }

  speechEnd() {
    this.send({ type: 'SPEECH_END', sessionId: this.state.sessionId, at: this.now });
  }

  /** Advance the clock and fire any due offscreen timers. */
  advance(ms: number) {
    this.now += ms;
    for (const [token, t] of [...this.timers]) {
      if (t.fireAt <= this.now) {
        this.timers.delete(token);
        this.send({ type: 'RESUME_TIMER_FIRED', sessionId: t.sessionId, token });
      }
    }
  }

  playing(tabId: number) {
    return this.tabs.get(tabId)!.playing;
  }

  effectTypes() {
    return this.effects.map((e) => e.type);
  }
}
