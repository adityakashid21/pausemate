import { meetingAdapterFor } from '@/lib/meeting/adapters';
import type { MeetingToBackground } from '@/lib/messages';
import { detectMeetingPlatform } from '@/lib/platforms';
import { MEETING_MATCHES } from '@/lib/sites';

/**
 * Meeting microphone monitor. Watches the meeting UI with a MutationObserver
 * and reports MIC ON / OFF / UNKNOWN to the service worker. Reads the page
 * only; never touches the user's microphone or the meeting itself.
 *
 * Runs in all frames because the Zoom web client lives in an iframe. Sub-frames
 * only report when they actually contain the mic control.
 */
export default defineContentScript({
  matches: MEETING_MATCHES,
  allFrames: true,
  runAt: 'document_idle',
  main(ctx) {
    const platform = detectMeetingPlatform(location.href);
    const adapter = meetingAdapterFor(platform);
    const isTop = window === window.top;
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
      if (scheduled === null) scheduled = setTimeout(evaluate, 120);
    };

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
      attributeFilter: ['aria-label', 'aria-pressed', 'data-is-muted', 'data-state', 'title', 'data-tooltip'],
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
    });
  },
});
