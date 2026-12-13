/**
 * Meeting microphone adapters (DOM side). Each adapter finds the platform's
 * mic toggle and whether the user is inside a call. Interpretation of the
 * control's attributes lives in ./micInterpret.ts (pure, unit-tested).
 *
 * If a platform changes its UI and the control cannot be found, adapters
 * return UNKNOWN — never a guessed OFF.
 */
import type { MeetingPlatformId } from '../types';
import { interpretMicControl, looksLikeMicControl, type ControlSnapshot, type MicReading } from './micInterpret';

export interface MeetingReading extends MicReading {
  inCall: boolean;
  /** Whether this document contains the mic control at all. */
  hasControl: boolean;
}

export interface MeetingAdapter {
  platform: MeetingPlatformId;
  read(doc: Document): MeetingReading;
}

const labelOf = (el: Element) =>
  el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('data-tooltip') || '';

function snapshot(el: Element): ControlSnapshot {
  return {
    ariaLabel: el.getAttribute('aria-label'),
    title: el.getAttribute('title'),
    tooltip: el.getAttribute('data-tooltip'),
    ariaPressed: el.getAttribute('aria-pressed'),
    dataIsMuted: el.getAttribute('data-is-muted'),
    dataState: el.getAttribute('data-state'),
    ariaChecked: el.getAttribute('aria-checked'),
  };
}

const visible = (el: Element) => {
  const r = (el as HTMLElement).getBoundingClientRect?.();
  return !r || r.width > 0 || r.height > 0;
};

function firstMatch(doc: Document, selectors: string, platform: MeetingPlatformId): Element | null {
  const all = [...doc.querySelectorAll(selectors)].filter((el) => looksLikeMicControl(labelOf(el), platform));
  return all.find(visible) ?? all[0] ?? null;
}

function finish(platform: MeetingPlatformId, control: Element | null, inCall: boolean): MeetingReading {
  if (!control) {
    return {
      mic: 'unknown',
      inCall,
      hasControl: false,
      detail: inCall ? 'In a call, but the mic button was not found.' : 'No mic control on this page.',
    };
  }
  return { ...interpretMicControl(platform, snapshot(control)), inCall, hasControl: true };
}

const googleMeet: MeetingAdapter = {
  platform: 'google-meet',
  read(doc) {
    // The mic toggle (in-call: <button>, pre-join: div[role=button]) carries data-is-muted.
    const control =
      firstMatch(doc, '[data-is-muted][aria-label], [data-is-muted][data-tooltip]', 'google-meet') ??
      firstMatch(doc, 'button[aria-label*="microphone" i], [role="button"][aria-label*="microphone" i]', 'google-meet');
    const inCall = !!doc.querySelector(
      'button[jsname="CQylAd"], [aria-label*="Leave call" i], [data-participant-id] [data-is-muted], [data-requested-participant-id]',
    );
    return finish('google-meet', control, inCall);
  },
};

const zoom: MeetingAdapter = {
  platform: 'zoom',
  read(doc) {
    const control = firstMatch(
      doc,
      '.join-audio-container__btn, button[aria-label*="microphone" i], button[aria-label^="mute" i], button[aria-label^="unmute" i], button[aria-label*="join audio" i]',
      'zoom',
    );
    const inCall = !!doc.querySelector(
      '.footer__leave-btn, button[aria-label="Leave" i], button[aria-label*="leave meeting" i], .meeting-app, #wc-footer',
    );
    return finish('zoom', control, inCall || !!control);
  },
};

const teams: MeetingAdapter = {
  platform: 'teams',
  read(doc) {
    const control =
      doc.querySelector('#microphone-button, [data-tid="microphone-button"], button[data-tid="toggle-mute"]') ??
      firstMatch(doc, 'button[aria-label*="ctrl+shift+m" i], button[aria-label*="mic" i], button[aria-label*="mute" i]', 'teams');
    const inCall = !!doc.querySelector(
      '#hangup-button, [data-tid="hangup-main-btn"], [data-tid="call-hangup"], button[aria-label*="Leave" i][data-tid]',
    );
    return finish('teams', control, inCall || !!control);
  },
};

/**
 * Beta adapters for optional sites. They read the mic button's label (and
 * Discord's aria-checked switch); anything unclear stays UNKNOWN. "In call" is
 * detected from a visible leave/hang-up control, so chat pages (Discord, Slack)
 * outside a call never trigger warnings or reminders.
 */
function betaAdapter(platform: MeetingPlatformId, micSelector: string, leaveSelector: string): MeetingAdapter {
  return {
    platform,
    read(doc) {
      const leave = [...doc.querySelectorAll(leaveSelector)].find(visible);
      const control = firstMatch(doc, micSelector, platform);
      return finish(platform, control, !!leave);
    },
  };
}

const LEAVE = '[aria-label*="leave" i], [aria-label*="hang up" i], [aria-label*="end call" i]';

const webex = betaAdapter(
  'webex',
  'button[data-test*="microphone" i], button[aria-label*="mute" i], button[aria-label*="microphone" i]',
  `${LEAVE}, button[data-test*="leave" i]`,
);
const jitsi = betaAdapter(
  'jitsi',
  '.toolbox-button[aria-label*="mute" i], [role="button"][aria-label*="microphone" i], button[aria-label*="mute" i]',
  `${LEAVE}, .hangup-button`,
);
const discord = betaAdapter(
  'discord',
  'button[role="switch"][aria-label="Mute"], button[role="switch"][aria-label="Unmute"], [role="switch"][aria-label*="mute" i]',
  '[aria-label="Disconnect"], button[aria-label*="disconnect" i]',
);
const slack = betaAdapter(
  'slack',
  'button[aria-label*="mic" i], button[aria-label*="mute" i], [data-qa*="huddle"][aria-label*="mute" i]',
  '[aria-label*="leave huddle" i], [data-qa*="huddle_leave" i]',
);

export function meetingAdapterFor(platform: MeetingPlatformId): MeetingAdapter | null {
  switch (platform) {
    case 'google-meet':
      return googleMeet;
    case 'zoom':
      return zoom;
    case 'teams':
      return teams;
    case 'webex':
      return webex;
    case 'jitsi':
      return jitsi;
    case 'discord':
      return discord;
    case 'slack':
      return slack;
    default:
      return null; // unsupported platform → mic state UNKNOWN
  }
}
