/**
 * MAIN-world media engine. Runs inside the music page's own JavaScript world
 * (no chrome.* APIs here) so it can see every HTMLMediaElement — including
 * ones that are never attached to the DOM, which Spotify uses.
 *
 * It tracks *why* each play/pause happened, which is how PauseMate respects
 * user intent:
 *   - pauses/plays we trigger are pre-registered in `expected` and attributed
 *     to PauseMate when their events fire;
 *   - everything else is attributed to the user/page.
 *
 * Communication with the isolated-world bridge uses CustomEvents with JSON
 * string payloads (see lib/messages.ts).
 */
import {
  BRIDGE_TO_ENGINE_EVENT,
  ENGINE_TO_BRIDGE_EVENT,
  type BridgeToEngine,
  type EngineToBridge,
} from '../messages';
import { DEFAULT_GUARD, type GuardState, type MusicChangeCause, type PlayOutcome } from '../types';
import { adapterFor, type SiteAdapter } from './adapters';
import { decidePlayAttempt } from './guard';

type ExpectCause = 'extension' | 'user' | 'guard-speech' | 'guard-mic';
interface Expectation {
  at: number;
  cause: ExpectCause;
}
const EXPECT_WINDOW_MS = 2000;

declare global {
  interface Window {
    __pausemateEngine?: { announce(): void };
  }
}

export function installMediaEngine() {
  if (window.__pausemateEngine) {
    window.__pausemateEngine.announce();
    return;
  }

  const adapter: SiteAdapter = adapterFor(location.href);
  const registry = new Set<HTMLMediaElement>();
  const expectPlay = new WeakMap<HTMLMediaElement, Expectation>();
  const expectPause = new WeakMap<HTMLMediaElement, Expectation>();
  const wasAudible = new WeakMap<HTMLMediaElement, boolean>();
  /** Elements PauseMate paused because of speech → the only ones auto-resume touches. */
  const pausedForSpeech = new Set<HTMLMediaElement>();
  /** Elements whose play attempt is held by the mic warning, awaiting "Play anyway". */
  const heldByGuard = new Set<HTMLMediaElement>();
  let lastPlayed: HTMLMediaElement | null = null;
  let guard: GuardState = { ...DEFAULT_GUARD };
  /** "Play anyway" stays valid while the condition that triggered it is unchanged. */
  let micOverride: GuardState['micWarning'] | null = null;
  let speechOverride = false;

  // ─── messaging ───────────────────────────────────────────────────────────
  const emit = (msg: EngineToBridge) =>
    document.dispatchEvent(new CustomEvent(ENGINE_TO_BRIDGE_EVENT, { detail: JSON.stringify(msg) }));

  const isAudible = (el: HTMLMediaElement) => !el.muted && el.volume > 0;
  const isPlaying = (el: HTMLMediaElement) => !el.paused && !el.ended;
  const musicElements = () => [...registry].filter((el) => adapter.include(el));
  const anyPlaying = () => musicElements().some((el) => isPlaying(el) && isAudible(el));
  const controllable = () => musicElements().length > 0;

  function report(cause: MusicChangeCause) {
    emit({ kind: 'state', playing: anyPlaying(), controllable: controllable(), cause, title: adapter.title() });
  }

  function take(map: WeakMap<HTMLMediaElement, Expectation>, el: HTMLMediaElement): Expectation | null {
    const e = map.get(el);
    if (!e) return null;
    map.delete(el);
    return Date.now() - e.at < EXPECT_WINDOW_MS ? e : null;
  }

  // ─── element registry ────────────────────────────────────────────────────
  function register(el: HTMLMediaElement) {
    if (registry.has(el)) return;
    registry.add(el);
    wasAudible.set(el, isAudible(el));
    el.addEventListener('play', () => onPlay(el));
    el.addEventListener('pause', () => onPause(el));
    el.addEventListener('ended', () => {
      pausedForSpeech.delete(el);
      report('ended');
    });
    el.addEventListener('volumechange', () => onVolumeChange(el));
    el.addEventListener('emptied', () => {
      // SPA navigation replaced the source: anything we were holding is stale.
      pausedForSpeech.delete(el);
      heldByGuard.delete(el);
    });
    // Keep the set bounded on long sessions (old detached, paused elements).
    if (registry.size > 64) {
      for (const old of registry) {
        if (old !== el && old.paused && !old.isConnected) {
          registry.delete(old);
          if (registry.size <= 48) break;
        }
      }
    }
  }

  // Catch elements that start via play() even when never attached to the DOM.
  const proto = HTMLMediaElement.prototype;
  const originalPlay = proto.play;
  proto.play = function patchedPlay(this: HTMLMediaElement) {
    register(this);
    return originalPlay.call(this);
  };
  // Catch in-DOM elements that start via the autoplay attribute. Capture phase
  // on document sees non-bubbling media events for attached elements, and runs
  // before the element's own listeners, so registration happens in time.
  document.addEventListener(
    'play',
    (e) => {
      if (e.target instanceof HTMLMediaElement) register(e.target);
    },
    true,
  );
  const scan = () => {
    const before = registry.size;
    document.querySelectorAll('video, audio').forEach((el) => register(el as HTMLMediaElement));
    // The initial hello may have been sent before the DOM existed: correct it.
    if (registry.size !== before) report('snapshot');
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scan, { once: true });
  else scan();

  // ─── event handling ──────────────────────────────────────────────────────
  function onPlay(el: HTMLMediaElement) {
    if (!adapter.include(el)) return;
    lastPlayed = el;
    const ours = take(expectPlay, el);
    if (ours) {
      pausedForSpeech.delete(el);
      heldByGuard.delete(el);
      report(ours.cause === 'user' ? 'user' : 'extension');
      return;
    }
    guardPlayback(el);
  }

  /** A play attempt we did not cause. Decide instantly whether to hold it. */
  function guardPlayback(el: HTMLMediaElement) {
    const decision = decidePlayAttempt(guard, {
      initiatedByExtension: false,
      micOverride: micOverride !== null && micOverride === guard.micWarning,
      speechOverride,
      audible: isAudible(el),
    });
    if (decision === 'allow') {
      pausedForSpeech.delete(el);
      heldByGuard.delete(el);
      report('user');
      return;
    }
    const cause: ExpectCause = decision === 'block-speech' ? 'guard-speech' : 'guard-mic';
    pauseElement(el, cause);
    if (decision === 'block-speech') pausedForSpeech.add(el);
    else heldByGuard.add(el);
    report(cause);
    emit({
      kind: 'blocked-play',
      reason: decision === 'block-speech' ? 'speech' : decision === 'block-mic-on' ? 'mic-on' : 'mic-unknown',
    });
  }

  function onPause(el: HTMLMediaElement) {
    if (!adapter.include(el)) return;
    const ours = take(expectPause, el);
    if (ours) {
      if (ours.cause === 'guard-speech' || ours.cause === 'guard-mic') return; // already reported
      report(ours.cause === 'user' ? 'user' : 'extension');
      return;
    }
    if (el.ended) return; // 'ended' handler reports
    // The user (or the page) paused: forget anything we planned to resume.
    pausedForSpeech.delete(el);
    heldByGuard.delete(el);
    report('user');
  }

  /** Unmuting a playing element starts audible playback without a 'play' event. */
  function onVolumeChange(el: HTMLMediaElement) {
    const before = wasAudible.get(el) ?? false;
    const now = isAudible(el);
    wasAudible.set(el, now);
    if (!adapter.include(el) || before === now || !isPlaying(el)) return;
    if (now) guardPlayback(el);
    else report('user');
  }

  // ─── control ─────────────────────────────────────────────────────────────
  function pauseElement(el: HTMLMediaElement, cause: ExpectCause) {
    expectPause.set(el, { at: Date.now(), cause });
    if (adapter.nativePause?.(el)) return;
    el.pause();
  }

  async function playElement(el: HTMLMediaElement, cause: ExpectCause): Promise<PlayOutcome> {
    expectPlay.set(el, { at: Date.now(), cause });
    try {
      if (adapter.nativePlay?.(el)) {
        if (await waitForPlaying(el, 1200)) return 'ok';
      }
      expectPlay.set(el, { at: Date.now(), cause });
      await originalPlay.call(el);
      return 'ok';
    } catch (e) {
      expectPlay.delete(el);
      // Chrome's autoplay policy rejected a programmatic play(). Report it honestly.
      if (e instanceof DOMException && e.name === 'NotAllowedError') return 'blocked';
      return 'error';
    }
  }

  function waitForPlaying(el: HTMLMediaElement, timeoutMs: number): Promise<boolean> {
    if (!el.paused) return Promise.resolve(true);
    return new Promise((resolve) => {
      const done = (v: boolean) => {
        el.removeEventListener('play', onP);
        clearTimeout(t);
        resolve(v);
      };
      const onP = () => done(true);
      const t = setTimeout(() => done(!el.paused), timeoutMs);
      el.addEventListener('play', onP);
    });
  }

  function pauseAllPlaying(cause: 'extension' | 'user'): boolean {
    let paused = false;
    for (const el of musicElements()) {
      if (!isPlaying(el) || !isAudible(el)) continue; // only music that is actually playing
      pauseElement(el, cause);
      if (cause === 'extension') pausedForSpeech.add(el);
      else pausedForSpeech.delete(el);
      paused = true;
    }
    return paused;
  }

  async function resume(mode: 'auto' | 'manual' | 'play-anyway'): Promise<PlayOutcome> {
    let targets: HTMLMediaElement[];
    if (mode === 'play-anyway') {
      if (guard.micWarning !== 'none') micOverride = guard.micWarning;
      if (guard.speechActive) speechOverride = true;
      targets = [...heldByGuard, ...pausedForSpeech];
    }
    else if (mode === 'auto') targets = [...pausedForSpeech];
    else {
      targets = [...pausedForSpeech];
      if (!targets.length && lastPlayed && registry.has(lastPlayed)) targets = [lastPlayed];
      if (!targets.length) targets = musicElements().slice(-1);
    }
    targets = targets.filter((el) => el.paused && !el.ended);
    if (!targets.length) return 'no-media';
    const cause: ExpectCause = mode === 'play-anyway' ? 'user' : 'extension';
    const outcomes = await Promise.all(targets.map((el) => playElement(el, cause)));
    if (outcomes.includes('blocked')) return 'blocked';
    if (outcomes.every((o) => o === 'ok')) return 'ok';
    return outcomes.includes('ok') ? 'ok' : 'error';
  }

  // ─── bridge commands ─────────────────────────────────────────────────────
  document.addEventListener(BRIDGE_TO_ENGINE_EVENT, (e) => {
    let msg: BridgeToEngine;
    try {
      msg = JSON.parse(String((e as CustomEvent).detail));
    } catch {
      return;
    }
    if (msg.kind === 'guard') {
      const next = { ...DEFAULT_GUARD, ...msg.guard };
      if (next.micWarning !== guard.micWarning) micOverride = null;
      if (!next.speechActive) speechOverride = false;
      guard = next;
      return;
    }
    if (msg.kind !== 'command' || typeof msg.id !== 'number') return;
    const reply = (extra: { paused?: boolean; outcome?: PlayOutcome }) =>
      emit({ kind: 'reply', id: msg.id, playing: anyPlaying(), controllable: controllable(), ...extra });
    switch (msg.command) {
      case 'pause-for-speech':
        reply({ paused: pauseAllPlaying('extension') });
        break;
      case 'pause-by-user':
        heldByGuard.clear();
        reply({ paused: pauseAllPlaying('user') });
        break;
      case 'resume':
        void resume(msg.mode).then((outcome) => reply({ outcome }));
        break;
      case 'get-state':
        reply({});
        break;
    }
  });

  window.__pausemateEngine = { announce: () => emit({ kind: 'ready', site: adapter.site }) };
  window.__pausemateEngine.announce();
}
