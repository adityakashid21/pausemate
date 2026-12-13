import { describe, expect, it } from 'vitest';
import { interpretMicControl, looksLikeMicControl, micFromLabel } from '../src/lib/meeting/micInterpret';

describe('mic label parsing (labels describe the ACTION)', () => {
  it.each([
    ['Turn off microphone (ctrl + d)', 'on'],
    ['Turn on microphone (ctrl + d)', 'off'],
    ['Mute (Ctrl+Shift+M)', 'on'],
    ['Unmute (Ctrl+Shift+M)', 'off'],
    ['mute my microphone', 'on'],
    ['unmute my microphone', 'off'],
    ['Join Audio', 'off'],
    ['Microphone is off', 'off'],
    ['Mic is on', 'on'],
    ["You're muted", 'off'],
  ] as const)('%s → %s', (label, expected) => {
    expect(micFromLabel(label)).toBe(expected);
  });

  it.each(['Mute all', 'Participants', 'Turn off camera', '', 'Settings'])('"%s" is not a mic reading', (label) => {
    expect(micFromLabel(label)).toBeNull();
  });
});

describe('identifying the mic control', () => {
  it('uses language-independent shortcuts', () => {
    expect(looksLikeMicControl('Mikrofon ausschalten (Strg + D)', 'google-meet')).toBe(true);
    expect(looksLikeMicControl('Désactiver le micro (ctrl + d)', 'google-meet')).toBe(true);
    expect(looksLikeMicControl('Stummschalten (Ctrl+Shift+M)', 'teams')).toBe(true);
  });
  it('rejects the camera toggle', () => {
    expect(looksLikeMicControl('Turn off camera (ctrl + e)', 'google-meet')).toBe(false);
    expect(looksLikeMicControl('Kamera ausschalten', 'google-meet')).toBe(false);
  });
});

describe('platform interpretation', () => {
  it('Google Meet: data-is-muted is authoritative and locale-independent', () => {
    expect(interpretMicControl('google-meet', { dataIsMuted: 'false', ariaLabel: 'Mikrofon ausschalten (Strg + D)' }).mic).toBe('on');
    expect(interpretMicControl('google-meet', { dataIsMuted: 'true', ariaLabel: 'anything' }).mic).toBe('off');
  });

  it('Google Meet: falls back to the label when the attribute is missing', () => {
    expect(interpretMicControl('google-meet', { ariaLabel: 'Turn off microphone (ctrl + d)' }).mic).toBe('on');
  });

  it('Teams: data-state', () => {
    expect(interpretMicControl('teams', { dataState: 'mic' }).mic).toBe('on');
    expect(interpretMicControl('teams', { dataState: 'mic-off' }).mic).toBe('off');
    expect(interpretMicControl('teams', { ariaLabel: 'Unmute (Ctrl+Shift+M)' }).mic).toBe('off');
  });

  it('Zoom: labels', () => {
    expect(interpretMicControl('zoom', { ariaLabel: 'mute my microphone' }).mic).toBe('on');
    expect(interpretMicControl('zoom', { ariaLabel: 'join audio' }).mic).toBe('off');
  });

  it('Discord: state comes from aria-checked, never from the constant "Mute" label', () => {
    expect(interpretMicControl('discord', { ariaLabel: 'Mute', ariaChecked: 'true' }).mic).toBe('off');
    expect(interpretMicControl('discord', { ariaLabel: 'Mute', ariaChecked: 'false' }).mic).toBe('on');
    expect(interpretMicControl('discord', { ariaLabel: 'Mute' }).mic).toBe('unknown');
  });

  it('Webex / Jitsi / Slack: label based', () => {
    expect(interpretMicControl('webex', { ariaLabel: 'Unmute' }).mic).toBe('off');
    expect(interpretMicControl('jitsi', { ariaLabel: 'Mute microphone' }).mic).toBe('on');
    expect(interpretMicControl('slack', { ariaLabel: 'Turn on microphone' }).mic).toBe('off');
  });

  it('returns UNKNOWN — never OFF — when the state cannot be read', () => {
    expect(interpretMicControl('google-meet', { ariaLabel: 'Mikrofon' }).mic).toBe('unknown');
    expect(interpretMicControl('zoom', {}).mic).toBe('unknown');
  });
});
