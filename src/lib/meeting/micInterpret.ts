/**
 * Pure interpretation of meeting-UI microphone controls. No DOM access here, so
 * every rule is unit-tested. DOM lookup lives in ./adapters.ts.
 *
 * Important: meeting buttons usually describe the ACTION they perform, not the
 * current state. "Turn off microphone" / "Mute" means the mic is currently ON.
 */
import type { MeetingPlatformId, MicState } from '../types';

export interface ControlSnapshot {
  ariaLabel?: string | null;
  title?: string | null;
  tooltip?: string | null;
  ariaPressed?: string | null;
  dataIsMuted?: string | null;
  dataState?: string | null;
  ariaChecked?: string | null;
}

export interface MicReading {
  mic: MicState;
  detail: string;
}

/** Parse an (English) action/state label. Returns null when it says nothing reliable. */
export function micFromLabel(raw: string | null | undefined): MicState | null {
  if (!raw) return null;
  const label = raw.toLowerCase().replace(/\s+/g, ' ').trim();
  if (!label) return null;
  if (/\bmute all\b|\bmute everyone\b|\bparticipants?\b/.test(label)) return null;

  // State descriptions ("Microphone is off", "You are muted").
  if (/\byou('| a)re muted\b/.test(label)) return 'off';
  if (/\b(mic|microphone) (is )?(off|muted|disabled)\b/.test(label)) return 'off';
  if (/\b(mic|microphone) (is )?(on|unmuted|enabled|live)\b/.test(label)) return 'on';

  // Action descriptions.
  if (/\bjoin audio\b|\bconnect audio\b/.test(label)) return 'off'; // audio not connected at all
  if (/\bturn on (the |your )?(mic|microphone)\b/.test(label)) return 'off';
  if (/\bturn off (the |your )?(mic|microphone)\b/.test(label)) return 'on';
  if (/\bunmute\b/.test(label)) return 'off';
  if (/\bmute\b/.test(label)) return 'on';
  return null;
}

/** Does this label belong to the mic control (and not camera/screen-share)? */
export function looksLikeMicControl(raw: string | null | undefined, platform: MeetingPlatformId): boolean {
  if (!raw) return false;
  const label = raw.toLowerCase();
  // Keyboard shortcuts are language-independent and identify the mic toggle exactly.
  if (platform === 'google-meet' && /(ctrl|⌘|cmd)\s*\+\s*d\b/.test(label)) return true;
  if (platform === 'teams' && /ctrl\s*\+\s*shift\s*\+\s*m\b/.test(label)) return true;
  if (platform === 'zoom' && /alt\s*\+\s*a\b/.test(label)) return true;
  if (/(camera|cam\b|video|kamera|cámara|câmera|caméra|screen|present)/.test(label)) return false;
  return /(microphone|\bmic\b|micro|mikrofon|micrófono|microfone|microfono|マイク|麦克风|麥克風|마이크|микрофон|\bmute\b|\bunmute\b|join audio)/.test(
    label,
  );
}

/** Platform-aware interpretation of one control. */
export function interpretMicControl(platform: MeetingPlatformId, c: ControlSnapshot): MicReading {
  const label = c.ariaLabel || c.title || c.tooltip || '';

  if (platform === 'google-meet') {
    // Meet exposes the real state in data-is-muted on the toggle itself.
    if (c.dataIsMuted === 'true') return { mic: 'off', detail: 'Google Meet mic toggle reports muted.' };
    if (c.dataIsMuted === 'false') return { mic: 'on', detail: 'Google Meet mic toggle reports unmuted.' };
  }

  if (platform === 'teams' && c.dataState) {
    const st = c.dataState.toLowerCase();
    if (st === 'mic-off' || st === 'muted') return { mic: 'off', detail: 'Teams mic button state is muted.' };
    if (st === 'mic' || st === 'unmuted') return { mic: 'on', detail: 'Teams mic button state is unmuted.' };
  }

  if (platform === 'discord') {
    // Discord's mute switch keeps the label "Mute" and toggles aria-checked
    // (true = muted). The label alone would be misleading, so never use it.
    if (c.ariaChecked === 'true') return { mic: 'off', detail: 'Discord mute switch is on (muted).' };
    if (c.ariaChecked === 'false') return { mic: 'on', detail: 'Discord mute switch is off (mic live).' };
    return { mic: 'unknown', detail: 'Found the Discord mute switch but could not read its state.' };
  }

  const fromLabel = micFromLabel(label);
  if (fromLabel) {
    return { mic: fromLabel, detail: `Read from the mic button label "${label.slice(0, 60)}".` };
  }
  return { mic: 'unknown', detail: 'Found the mic control but could not read its state.' };
}
