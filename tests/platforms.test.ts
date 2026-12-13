import { describe, expect, it } from 'vitest';
import { detectMeetingPlatform, detectMusicSite, isCapturableUrl } from '../src/lib/platforms';
import { normalizeSettings } from '../src/lib/settings';
import { DEFAULT_SETTINGS } from '../src/lib/types';

describe('platform detection', () => {
  it.each([
    ['https://meet.google.com/abc-defg-hij', 'google-meet'],
    ['https://app.zoom.us/wc/123/join', 'zoom'],
    ['https://us02web.zoom.us/wc/join/123', 'zoom'],
    ['https://teams.microsoft.com/v2/', 'teams'],
    ['https://teams.live.com/_#/meet', 'teams'],
    ['https://example.com/call', 'unknown'],
    ['https://evilzoom.us.example.com', 'unknown'],
    ['http://meet.google.com/x', 'unknown'],
    ['chrome://extensions', 'unknown'],
    [undefined, 'unknown'],
  ] as const)('%s → %s', (url, expected) => {
    expect(detectMeetingPlatform(url)).toBe(expected);
  });

  it.each([
    ['https://www.youtube.com/watch?v=x', 'youtube'],
    ['https://music.youtube.com/watch?v=x', 'youtube-music'],
    ['https://open.spotify.com/', 'spotify'],
    ['https://soundcloud.com/', 'generic'],
  ] as const)('%s → %s', (url, expected) => {
    expect(detectMusicSite(url)).toBe(expected);
  });

  it('refuses to capture chrome:// and store pages', () => {
    expect(isCapturableUrl('chrome://newtab')).toBe(false);
    expect(isCapturableUrl('https://chromewebstore.google.com/detail/x')).toBe(false);
    expect(isCapturableUrl('https://meet.google.com/x')).toBe(true);
  });
});

describe('settings', () => {
  it('defaults: auto-resume OFF, 2 s delay, mic warning ON', () => {
    expect(DEFAULT_SETTINGS).toEqual({
      autoResumeEnabled: false,
      autoResumeDelaySec: 2,
      micWarningEnabled: true,
      sensitivity: 'balanced',
    });
    expect(normalizeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
  });

  it('rejects invalid stored values', () => {
    expect(normalizeSettings({ autoResumeDelaySec: 7, autoResumeEnabled: 'yes', sensitivity: 'max' })).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings({ autoResumeDelaySec: 10, autoResumeEnabled: true }).autoResumeDelaySec).toBe(10);
  });
});
