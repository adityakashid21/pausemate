import { meetingAdapterFor } from '@/lib/meeting/adapters';
import type { BackgroundToMeeting, MeetingToBackground } from '@/lib/messages';
import { showOverlay } from '@/lib/music/overlay';
import { detectMeetingPlatform } from '@/lib/platforms';
import { MEETING_MATCHES } from '@/lib/sites';

declare global {
  interface Window {
    __pausemateMeeting?: boolean;
  }
}

/**
 * Meeting microphone monitor. Watches the meeting UI with a MutationObserver
 * and reports MIC ON / OFF / UNKNOWN to the service worker. Reads the page
 * only; never touches the user's microphone or the meeting itself.
 *
 * Runs in all frames because the Zoom web client lives in an iframe. Sub-frames
 * only report when they actually contain the mic control.
 *
 * Also used (via runtime registration) on the optional meeting sites the user
 * enabled in Settings → More sites.
 */
export default defineContentScript({
  matches: MEETING_MATCHES,
  allFrames: true,
  runAt: 'document_idle',
  main(ctx) {
    if (window.__pausemateMeeting) return; // already running (e.g. injected after install)
    window.__pausemateMeeting = true;

    const platform = detectMeetingPlatform(location.href);
    const adapter = meetingAdapterFor(platform);
    const isTop = window === window.top;
    // Chat apps re-render constantly; evaluate them less often.
    const throttleMs = platform === 'discord' || platform === 'slack' ? 400 : 120;
    let lastJson = '';
    let scheduled: ReturnType<typeof setTimeout> | null = null;

    const evaluate = () => {
      scheduled = null;
      if (!adapter) return;
      const r = adapter.read(document);
      if (!isTop && !r.hasControl) return;
      const msg: MeetingToBackground = {
        target: 'background',
        type: 'MIC_STATE',
        platform,
        mic: r.mic,
        inCall: r.inCall,
        detail: r.detail,
        hasControl: r.hasControl,
      };
      const json = JSON.stringify(msg);
      if (json === lastJson) return;
      lastJson = json;
      send(msg);
    };

    const send = (msg: MeetingToBackground) => {
      if (!ctx.isValid) return;
      chrome.runtime.sendMessage(msg).catch(() => {
        lastJson = ''; // retry on next change/heartbeat
      });
    };

    const schedule = () => {
      if (scheduled === null) scheduled = setTimeout(evaluate, throttleMs);
    };

    // Reminder shown when you join a call without monitoring (Settings toggle).
    const onMessage = (raw: unknown, _s: chrome.runtime.MessageSender, sendResponse: (r: unknown) => void) => {
      const msg = raw as BackgroundToMeeting;
      if (!msg || msg.target !== 'meeting' || msg.type !== 'SHOW_REMINDER') return false;
      showOverlay({
        kind: 'info',
        title: 'Want PauseMate to pause your music?',
        text: msg.shortcut
          ? `Press ${msg.shortcut} on this tab (or click the PauseMate icon → Start Monitoring). Your music will pause whenever someone speaks.`
          : 'Click the PauseMate icon on this tab → Start Monitoring. Your music will pause whenever someone speaks.',
        durationMs: 12_000,
      });
      sendResponse({ ok: true });
      return false;
    };
    chrome.runtime.onMessage.addListener(onMessage);

    if (!adapter) {
      if (isTop) {
        send({
          target: 'background',
          type: 'MIC_STATE',
          platform,
          mic: 'unknown',
          inCall: false,
          detail: 'This meeting platform is not supported for microphone detection.',
        });
      }
      return;
    }

    const observer = new MutationObserver(schedule);
    observer.observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['aria-label', 'aria-pressed', 'aria-checked', 'data-is-muted', 'data-state', 'title', 'data-tooltip'],
    });
    evaluate();
    // Heartbeat: re-send periodically so a restarted service worker re-learns the state.
    const heartbeat = ctx.setInterval(() => {
      lastJson = '';
      evaluate();
    }, 5000);
    ctx.onInvalidated(() => {
      observer.disconnect();
      clearInterval(heartbeat);
      chrome.runtime.onMessage.removeListener(onMessage);
      window.__pausemateMeeting = false;
    });
  },
});
