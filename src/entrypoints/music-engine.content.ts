import { installMediaEngine } from '@/lib/music/engine';
import { MUSIC_MATCHES } from '@/lib/sites';

/**
 * MAIN-world media engine for music sites. Runs at document_start so the
 * play() hook is in place before the site creates its players.
 */
export default defineContentScript({
  matches: MUSIC_MATCHES,
  world: 'MAIN',
  runAt: 'document_start',
  main() {
    installMediaEngine();
  },
});
