import { installBridge } from '@/lib/music/bridge';
import { MUSIC_MATCHES } from '@/lib/sites';

/** Isolated-world bridge between the media engine and the service worker. */
export default defineContentScript({
  matches: MUSIC_MATCHES,
  runAt: 'document_start',
  main() {
    installBridge();
  },
});
