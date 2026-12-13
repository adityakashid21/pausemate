/** Match patterns for supported sites. Shared by the manifest config, background and UI. */
export const MEETING_MATCHES = [
  'https://meet.google.com/*',
  'https://*.zoom.us/*',
  'https://teams.microsoft.com/*',
  'https://teams.live.com/*',
  'https://teams.cloud.microsoft/*',
];

export const MUSIC_MATCHES = ['https://www.youtube.com/*', 'https://music.youtube.com/*', 'https://open.spotify.com/*'];

/**
 * Optional sites. NOT granted at install: the user switches each one on in
 * Settings → More sites, Chrome asks for that site's permission, and only then
 * PauseMate's scripts run there. Switching it off removes the permission.
 */
export interface ExtraSite {
  id: string;
  name: string;
  kind: 'meeting' | 'music';
  origins: string[];
  /** Shown in settings, e.g. what works there. */
  note: string;
}

export const EXTRA_SITES: ExtraSite[] = [
  {
    id: 'webex',
    name: 'Webex',
    kind: 'meeting',
    origins: ['https://*.webex.com/*'],
    note: 'Microphone status (beta) and meeting reminder.',
  },
  {
    id: 'jitsi',
    name: 'Jitsi Meet',
    kind: 'meeting',
    origins: ['https://meet.jit.si/*'],
    note: 'meet.jit.si. Microphone status (beta) and meeting reminder.',
  },
  {
    id: 'discord',
    name: 'Discord',
    kind: 'meeting',
    origins: ['https://discord.com/*'],
    note: 'Voice channels and calls in the browser. Microphone status (beta).',
  },
  {
    id: 'slack',
    name: 'Slack huddles',
    kind: 'meeting',
    origins: ['https://app.slack.com/*'],
    note: 'Huddles in the browser. Microphone status (beta).',
  },
  {
    id: 'soundcloud',
    name: 'SoundCloud',
    kind: 'music',
    origins: ['https://soundcloud.com/*'],
    note: 'Pause / resume automatically.',
  },
  {
    id: 'apple-music',
    name: 'Apple Music',
    kind: 'music',
    origins: ['https://music.apple.com/*'],
    note: 'music.apple.com web player.',
  },
  {
    id: 'amazon-music',
    name: 'Amazon Music',
    kind: 'music',
    origins: [
      'https://music.amazon.com/*',
      'https://music.amazon.in/*',
      'https://music.amazon.co.uk/*',
      'https://music.amazon.de/*',
      'https://music.amazon.ca/*',
    ],
    note: 'Web player (.com, .in, .co.uk, .de, .ca).',
  },
  {
    id: 'deezer',
    name: 'Deezer',
    kind: 'music',
    origins: ['https://www.deezer.com/*'],
    note: 'Web player.',
  },
];

export const EXTRA_ORIGINS = EXTRA_SITES.flatMap((s) => s.origins);

/** Does a URL belong to one of the optional sites? (pure; for UI hints) */
export function extraSiteForUrl(url: string | undefined | null): ExtraSite | null {
  if (!url) return null;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  return (
    EXTRA_SITES.find((s) =>
      s.origins.some((o) => {
        const host = o.replace(/^https:\/\//, '').replace(/\/\*$/, '');
        if (u.protocol !== 'https:') return false;
        return host.startsWith('*.') ? u.hostname === host.slice(2) || u.hostname.endsWith(host.slice(1)) : u.hostname === host;
      }),
    ) ?? null
  );
}
