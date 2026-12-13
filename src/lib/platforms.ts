import type { MeetingPlatformId, MusicSiteId } from './types';

/** Identify a meeting platform from a tab URL. Pure; safe to use anywhere. */
export function detectMeetingPlatform(url: string | undefined | null): MeetingPlatformId {
  if (!url) return 'unknown';
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return 'unknown';
  }
  if (u.protocol !== 'https:') return 'unknown';
  const host = u.hostname;
  if (host === 'meet.google.com') return 'google-meet';
  if (host === 'zoom.us' || host.endsWith('.zoom.us')) return 'zoom';
  if (host === 'teams.microsoft.com' || host === 'teams.live.com' || host === 'teams.cloud.microsoft') {
    return 'teams';
  }
  return 'unknown';
}

/** Identify a supported music site from a URL. 'generic' for anything else. */
export function detectMusicSite(url: string | undefined | null): MusicSiteId {
  if (!url) return 'generic';
  try {
    const host = new URL(url).hostname;
    if (host === 'music.youtube.com') return 'youtube-music';
    if (host === 'www.youtube.com' || host === 'youtube.com' || host === 'm.youtube.com') return 'youtube';
    if (host === 'open.spotify.com') return 'spotify';
  } catch {
    /* fall through */
  }
  return 'generic';
}

export function platformDisplayName(p: MeetingPlatformId): string {
  switch (p) {
    case 'google-meet':
      return 'Google Meet';
    case 'zoom':
      return 'Zoom';
    case 'teams':
      return 'Microsoft Teams';
    default:
      return 'Unrecognised site';
  }
}

export function musicSiteDisplayName(s: MusicSiteId): string {
  switch (s) {
    case 'youtube':
      return 'YouTube';
    case 'youtube-music':
      return 'YouTube Music';
    case 'spotify':
      return 'Spotify';
    default:
      return 'Web media';
  }
}

/** Pages Chrome never lets an extension capture or script. */
export function isCapturableUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  return /^https?:\/\//i.test(url) && !/^https:\/\/chromewebstore\.google\.com/i.test(url);
}
