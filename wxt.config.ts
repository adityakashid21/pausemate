import { defineConfig } from 'wxt';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// Supported sites live in one place so the manifest stays minimal and explicit.
import { EXTRA_ORIGINS, MEETING_MATCHES, MUSIC_MATCHES } from './src/lib/sites';
import { DEFAULT_SHORTCUT, TOGGLE_COMMAND } from './src/lib/commands';

const require = createRequire(import.meta.url);
const projectRoot = path.dirname(fileURLToPath(import.meta.url));

/**
 * Files the Silero VAD needs at runtime. They are copied from node_modules into
 * the extension's `vad/` folder so NOTHING executable is loaded from a CDN.
 */
function vadAssets() {
  const vadDist = path.join(path.dirname(require.resolve('@ricky0123/vad-web')), '.'); // .../vad-web/dist
  const ortDist = path.join(projectRoot, 'node_modules', 'onnxruntime-web', 'dist');
  return [
    { absoluteSrc: `${vadDist}/silero_vad_v5.onnx`, relativeDest: 'vad/silero_vad_v5.onnx' },
    { absoluteSrc: `${vadDist}/vad.worklet.bundle.min.js`, relativeDest: 'vad/vad.worklet.bundle.min.js' },
    { absoluteSrc: `${ortDist}/ort-wasm-simd-threaded.wasm`, relativeDest: 'vad/ort-wasm-simd-threaded.wasm' },
    { absoluteSrc: `${ortDist}/ort-wasm-simd-threaded.mjs`, relativeDest: 'vad/ort-wasm-simd-threaded.mjs' },
  ];
}


/**
 * E2E test build only (PAUSEMATE_E2E=1): also treats http://localhost pages as
 * music tabs so automated tests can drive local fixture pages. Written to a
 * separate folder; the production build never contains localhost access.
 */
const E2E = process.env.PAUSEMATE_E2E === '1';
const E2E_HOST = 'http://localhost/*';

export default defineConfig({
  srcDir: 'src',
  outDir: E2E ? '.output-e2e' : '.output',
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'PauseMate',
    description: 'Your music. Your meetings. Automatically balanced.',
    permissions: ['tabCapture', 'activeTab', 'offscreen', 'scripting', 'storage'],
    host_permissions: [...MEETING_MATCHES, ...MUSIC_MATCHES],
    // Extra sites are NOT granted at install; the user enables each one in Settings.
    optional_host_permissions: EXTRA_ORIGINS,
    commands: {
      [TOGGLE_COMMAND]: {
        suggested_key: { default: DEFAULT_SHORTCUT, mac: DEFAULT_SHORTCUT },
        description: 'Start or stop PauseMate monitoring on the current tab',
      },
    },
    action: {
      default_title: 'PauseMate',
    },
    minimum_chrome_version: '116',
    // 'wasm-unsafe-eval' lets the bundled ONNX Runtime compile its WebAssembly
    // (local speech detection). It does NOT allow JavaScript eval or remote code.
    content_security_policy: {
      extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self';",
    },
  },
  hooks: {
    'build:publicAssets': (_wxt, files) => {
      files.push(...vadAssets());
    },
    'build:manifestGenerated': (_wxt, manifest) => {
      if (!E2E) return;
      manifest.name = 'PauseMate (E2E test build)';
      manifest.host_permissions = [...(manifest.host_permissions ?? []), E2E_HOST];
      for (const cs of manifest.content_scripts ?? []) {
        // Matches arrays may be shared between entries: replace, never mutate.
        if (cs.matches?.some((m) => MUSIC_MATCHES.includes(m)) && !cs.matches.includes(E2E_HOST)) {
          cs.matches = [...cs.matches, E2E_HOST];
        }
      }
    },
  },
});
