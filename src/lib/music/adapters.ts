/**
 * Site adapters for the MAIN-world media engine.
 *
 * Every adapter uses the standard HTMLMediaElement API as the primary control
 * path (play()/pause()/events). Site-specific code only refines it:
 *  - which elements count as "the music" (ignore YouTube hover previews),
 *  - a readable title,
 *  - Spotify: prefer the player's own play/pause button so Spotify's internal
 *    player state stays consistent, with the media element as fallback.
 */
import type { MusicSiteId } from '../types';
import { detectMusicSite } from '../platforms';

export interface SiteAdapter {
  site: MusicSiteId;
  title(): string;
  /** Should this element be treated as music? */
  include(el: HTMLMediaElement): boolean;
  /** Site-native pause. Return true if handled (the element must end up paused). */
  nativePause?(el: HTMLMediaElement): boolean;
  /** Site-native play. Return true if a native control was triggered. */
  nativePlay?(el: HTMLMediaElement): boolean;
}

const text = (sel: string) => document.querySelector(sel)?.textContent?.trim() ?? '';

const youtube: SiteAdapter = {
  site: 'youtube',
  title: () => document.title.replace(/^\(\d+\)\s*/, '').replace(/\s*-\s*YouTube$/, '') || 'YouTube',
  // Hover previews on the home/search pages autoplay (muted) in a separate player.
  include: (el) => !el.closest('#inline-preview-player, ytd-video-preview, #video-preview'),
};

const youtubeMusic: SiteAdapter = {
  site: 'youtube-music',
  title: () => {
    const t = text('ytmusic-player-bar .title');
    const by = text('ytmusic-player-bar .byline');
    const artist = by.split('•')[0]?.trim() ?? '';
    return t ? (artist ? `${t} — ${artist}` : t) : document.title.replace(/\s*-\s*YouTube Music$/, '');
  },
  include: () => true,
};

function spotifyButton(): HTMLButtonElement | null {
  return document.querySelector<HTMLButtonElement>(
    '[data-testid="control-button-playpause"], [data-testid="now-playing-bar"] button[aria-label][data-testid*="playpause"]',
  );
}

const spotify: SiteAdapter = {
  site: 'spotify',
  title: () => {
    const t = text('[data-testid="context-item-info-title"]') || text('[data-testid="nowplaying-track-link"]');
    const a = text('[data-testid="context-item-info-artist"]');
    if (t) return a ? `${t} — ${a}` : t;
    return document.title.replace(/\s*\|\s*Spotify$/, '') || 'Spotify';
  },
  include: () => true,
  // Clicking Spotify's own toggle keeps its player state in sync. We only click
  // when the element's real state says the click will do what we want.
  nativePause: (el) => {
    const btn = spotifyButton();
    if (!btn || el.paused) return false;
    btn.click();
    return el.paused; // Spotify pauses synchronously in practice; otherwise caller falls back
  },
  nativePlay: (el) => {
    const btn = spotifyButton();
    if (!btn || !el.paused) return false;
    btn.click();
    return true;
  },
};

const generic: SiteAdapter = {
  site: 'generic',
  title: () => document.title || location.hostname,
  include: () => true,
};

/** Optional music sites: standard media API, site-specific title clean-up only. */
function webPlayer(site: MusicSiteId, suffix: RegExp, fallback: string): SiteAdapter {
  return {
    site,
    title: () => document.title.replace(suffix, '').trim() || fallback,
    include: () => true,
  };
}

export function adapterFor(url: string): SiteAdapter {
  const site = detectMusicSite(url);
  switch (site) {
    case 'youtube':
      return youtube;
    case 'youtube-music':
      return youtubeMusic;
    case 'spotify':
      return spotify;
    case 'soundcloud':
      return webPlayer(site, /\s*\|\s*Listen online.*$|\s*\|\s*SoundCloud$/i, 'SoundCloud');
    case 'apple-music':
      return webPlayer(site, /\s*[-–]\s*Apple Music$/i, 'Apple Music');
    case 'amazon-music':
      return webPlayer(site, /\s*\|\s*Amazon Music.*$/i, 'Amazon Music');
    case 'deezer':
      return webPlayer(site, /\s*[-|]\s*Deezer$/i, 'Deezer');
    default:
      return generic;
  }
}
