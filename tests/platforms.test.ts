import { describe, expect, it } from 'vitest';
import { detectMeetingPlatform, detectMusicSite, isCapturableUrl } from '../src/lib/platforms';
import { normalizeSettings } from '../src/lib/settings';
import { EXTRA_ORIGINS, EXTRA_SITES, MEETING_MATCHES, MUSIC_MATCHES, extraSiteForUrl } from '../src/lib/sites';
import { DEFAULT_SETTINGS } from '../src/lib/types';

describe('platform detection', () => {
  it.each([
    ['https://meet.google.com/abc-defg-hij', 'google-meet'],
    ['https://app.zoom.us/wc/123/join', 'zoom'],
    ['https://us02web.zoom.us/wc/join/123', 'zoom'],
    ['https://teams.microsoft.com/v2/', 'teams'],
    ['https://teams.live.com/_#/meet', 'teams'],
    ['https://example.com/call', 'unknown'],
    ['https://company.webex.com/meet/x', 'webex'],
    ['https://meet.jit.si/MyRoom', 'jitsi'],
    ['https://discord.com/channels/1/2', 'discord'],
    ['https://app.slack.com/client/T1/C1', 'slack'],
    ['https://webex.com.evil.example/', 'unknown'],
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
    ['https://soundcloud.com/artist/track', 'soundcloud'],
    ['https://music.apple.com/in/album/x', 'apple-music'],
    ['https://music.amazon.in/albums/x', 'amazon-music'],
    ['https://www.deezer.com/en/track/1', 'deezer'],
    ['https://bandcamp.com/', 'generic'],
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
      shortcutEnabled: true,
      meetingReminderEnabled: true,
    });
    expect(normalizeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
  });

  it('rejects invalid stored values', () => {
    expect(normalizeSettings({ autoResumeDelaySec: 7, autoResumeEnabled: 'yes', sensitivity: 'max' })).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings({ autoResumeDelaySec: 10, autoResumeEnabled: true }).autoResumeDelaySec).toBe(10);
  });
});

describe('optional sites', () => {
  it('every optional site is recognised from its own origins', () => {
    for (const site of EXTRA_SITES) {
      for (const origin of site.origins) {
        const sample = origin.replace('*.', 'sub.').replace(/\*$/, 'page');
        expect(extraSiteForUrl(sample)?.id).toBe(site.id);
      }
    }
  });

  it('optional origins are narrow, https-only and never overlap the always-on sites', () => {
    for (const o of EXTRA_ORIGINS) {
      expect(o).toMatch(/^https:\/\/(\*\.)?[a-z0-9.-]+\.[a-z]+\/\*$/);
      expect([...MEETING_MATCHES, ...MUSIC_MATCHES]).not.toContain(o);
    }
  });

  it('does not match look-alike hosts or http', () => {
    expect(extraSiteForUrl('https://notdiscord.com/')).toBeNull();
    expect(extraSiteForUrl('http://discord.com/')).toBeNull();
    expect(extraSiteForUrl('https://soundcloud.com.evil.io/')).toBeNull();
  });
});

describe('new settings', () => {
  it('shortcut and reminder default ON and can be turned off', () => {
    expect(normalizeSettings({ shortcutEnabled: false, meetingReminderEnabled: false })).toMatchObject({
      shortcutEnabled: false,
      meetingReminderEnabled: false,
    });
    expect(normalizeSettings({ shortcutEnabled: 'no' }).shortcutEnabled).toBe(true);
  });
});
