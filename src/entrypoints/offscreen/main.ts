/**
 * Offscreen document entry. Owns:
 *  - the meeting audio capture + speech detector (MeetingAudioEngine)
 *  - the auto-resume silence countdown (timers here are reliable for as long
 *    as monitoring runs; the service worker may be suspended at any time)
 *  - a heartbeat that keeps the service worker warm so speech pauses are fast
 */
import { MeetingAudioEngine } from '@/lib/audio/meetingAudioEngine';
import type { BackgroundToOffscreen, OffscreenStatus, OffscreenToBackground } from '@/lib/messages';

let engine: MeetingAudioEngine | null = null;
let sessionId: number | null = null;
let keepalive: ReturnType<typeof setInterval> | null = null;
let resumeTimer: { token: number; handle: ReturnType<typeof setTimeout> } | null = null;

function send(msg: OffscreenToBackground) {
  chrome.runtime.sendMessage(msg).catch(() => undefined);
}

async function startCapture(msg: Extract<BackgroundToOffscreen, { type: 'START_CAPTURE' }>) {
  await stopCapture();
  const sid = msg.sessionId;
  const e = new MeetingAudioEngine({
    onSpeechStart: (at) => send({ target: 'background', type: 'SPEECH_START', sessionId: sid, at }),
    onSpeechEnd: (at, misfire) => send({ target: 'background', type: 'SPEECH_END', sessionId: sid, at, misfire }),
    onCaptureEnded: (reason) => send({ target: 'background', type: 'CAPTURE_ENDED', sessionId: sid, reason }),
  });
  try {
    await e.start(msg.streamId, msg.sensitivity);
  } catch (err) {
    await e.stop();
    const text = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    return { ok: false, error: `Could not start meeting audio capture — ${text}` };
  }
  engine = e;
  sessionId = sid;
  keepalive = setInterval(() => send({ target: 'background', type: 'KEEPALIVE', sessionId: sid }), 20_000);
  return { ok: true };
}

async function stopCapture() {
  cancelTimer();
  if (keepalive) clearInterval(keepalive);
  keepalive = null;
  const e = engine;
  engine = null;
  sessionId = null;
  await e?.stop();
}

function cancelTimer(token?: number) {
  if (!resumeTimer) return;
  if (token !== undefined && resumeTimer.token !== token) return; // stale cancel
  clearTimeout(resumeTimer.handle);
  resumeTimer = null;
}

chrome.runtime.onMessage.addListener((raw: unknown, _sender, sendResponse) => {
  const msg = raw as BackgroundToOffscreen;
  if (!msg || msg.target !== 'offscreen') return false;
  switch (msg.type) {
    case 'START_CAPTURE':
      startCapture(msg).then(sendResponse);
      return true;
    case 'STOP_CAPTURE':
      stopCapture().then(() => sendResponse({ ok: true }));
      return true;
    case 'SET_SENSITIVITY':
      engine?.setSensitivity(msg.sensitivity);
      sendResponse({ ok: true });
      return false;
    case 'START_RESUME_TIMER': {
      cancelTimer();
      const { token, sessionId: sid, delayMs } = msg;
      resumeTimer = {
        token,
        handle: setTimeout(() => {
          resumeTimer = null;
          send({ target: 'background', type: 'RESUME_TIMER_FIRED', sessionId: sid, token });
        }, delayMs),
      };
      sendResponse({ ok: true });
      return false;
    }
    case 'CANCEL_RESUME_TIMER':
      cancelTimer(msg.token);
      sendResponse({ ok: true });
      return false;
    case 'PING': {
      const status: OffscreenStatus = { capturing: engine !== null, sessionId };
      sendResponse(status);
      return false;
    }
  }
  return false;
});

// Read-only diagnostics hook (used by the E2E test and handy in DevTools).
(globalThis as unknown as { __pausemateStatus: (resetPeak?: boolean) => unknown }).__pausemateStatus = (
  resetPeak = false,
) => ({
  sessionId,
  timerPending: resumeTimer !== null,
  engine: engine?.status(resetPeak) ?? null,
});

send({ target: 'background', type: 'OFFSCREEN_READY' });
