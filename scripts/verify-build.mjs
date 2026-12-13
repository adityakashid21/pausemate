// Verifies the PRODUCTION build in .output/chrome-mv3 is safe and complete.
// Run after `npm run build`:  npm run verify
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, '.output', 'chrome-mv3');
const problems = [];
const ok = (msg) => console.log(`  ok  ${msg}`);
const fail = (msg) => {
  problems.push(msg);
  console.log(`  FAIL ${msg}`);
};

if (!existsSync(join(out, 'manifest.json'))) {
  console.error('No build found. Run `npm run build` first.');
  process.exit(1);
}
const m = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8'));

console.log('Manifest');
m.manifest_version === 3 ? ok('Manifest V3') : fail('not Manifest V3');
const expectedPerms = ['activeTab', 'offscreen', 'scripting', 'storage', 'tabCapture'];
const perms = [...(m.permissions ?? [])].sort();
JSON.stringify(perms) === JSON.stringify(expectedPerms)
  ? ok(`permissions exactly: ${perms.join(', ')}`)
  : fail(`unexpected permissions: ${perms.join(', ')}`);
const forbidden = ['tabs', 'webRequest', 'history', 'cookies', 'debugger', 'audioCapture', 'notifications'];
for (const p of forbidden) if (perms.includes(p)) fail(`must not request "${p}"`);
const hosts = [...(m.host_permissions ?? []), ...(m.content_scripts ?? []).flatMap((c) => c.matches ?? [])];
hosts.some((h) => h === '<all_urls>' || h.startsWith('*://*/') || h.startsWith('http://*/') || h.startsWith('https://*/'))
  ? fail('broad host access found')
  : ok('no <all_urls> / wildcard host access');
hosts.some((h) => h.includes('localhost') || h.includes('127.0.0.1'))
  ? fail('localhost access leaked into the production build')
  : ok('no localhost access (E2E-only)');
const optional = m.optional_host_permissions ?? [];
optional.length && optional.every((o) => /^https:\/\/(\*\.)?[a-z0-9.-]+\.[a-z]+\/\*$/.test(o))
  ? ok(`${optional.length} optional site permissions, each a single https domain (granted only when the user enables it)`)
  : fail(`optional host permissions too broad or missing: ${optional.join(', ')}`);
m.commands?.['toggle-monitoring']?.suggested_key?.default === 'Alt+Shift+P'
  ? ok('keyboard command toggle-monitoring (Alt+Shift+P)')
  : fail('keyboard command missing');
const csp = m.content_security_policy?.extension_pages ?? '';
/unsafe-eval'/.test(csp.replace("'wasm-unsafe-eval'", ''))
  ? fail(`CSP allows JS eval: ${csp}`)
  : ok(`CSP: ${csp || '(default)'}`);
/https?:/.test(csp) ? fail('CSP allows remote script sources') : ok('CSP has no remote script sources');

console.log('Files');
const required = [
  'background.js',
  'offscreen.html',
  'popup.html',
  'options.html',
  'welcome.html',
  'content-scripts/meeting.js',
  'content-scripts/music-bridge.js',
  'content-scripts/music-engine.js',
  'vad/silero_vad_v5.onnx',
  'vad/vad.worklet.bundle.min.js',
  'vad/ort-wasm-simd-threaded.wasm',
  'vad/ort-wasm-simd-threaded.mjs',
  'icon/16.png',
  'icon/48.png',
  'icon/128.png',
];
for (const f of required) existsSync(join(out, f)) ? ok(f) : fail(`missing ${f}`);

console.log('Remote code');
const walk = (d) => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
const allowedUrl =
  /^https?:\/\/(www\.w3\.org|react\.dev\/errors|web\.dev\/cross-origin-isolation-guide|rolldown\.rs\/in-depth)|^https:\/\/(meet\.google\.com|teams\.(microsoft\.com|live\.com|cloud\.microsoft)|(www\.|music\.)?youtube\.com|open\.spotify\.com)(\/\*?)?$/; // match-pattern strings
const declaredPatterns = new Set([...hosts, ...optional]);
let flagged = 0;
for (const file of walk(out).filter((f) => /\.(m?js|html)$/.test(f))) {
  const text = readFileSync(file, 'utf8');
  for (const url of new Set(text.match(/https?:\/\/[a-zA-Z0-9.\-]+[^\s"'`)]*/g) ?? [])) {
    // Match-pattern strings declared in the manifest are data, not loadable code.
    if (!allowedUrl.test(url) && !declaredPatterns.has(url)) {
      flagged++;
      fail(`unexpected URL in ${relative(out, file)}: ${url}`);
    }
  }
  if (/<script[^>]+src=["']https?:/i.test(text)) fail(`remote <script> in ${relative(out, file)}`);
}
if (!flagged) ok('no CDN / remote URLs in bundled code (only XML namespaces, error-doc links, declared site patterns)');

console.log(problems.length ? `\n${problems.length} problem(s) found.` : '\nBuild verified.');
process.exit(problems.length ? 1 : 0);
