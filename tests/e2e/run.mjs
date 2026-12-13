// Real-browser end-to-end test for PauseMate.
//
// Loads the E2E build (.output-e2e/chrome-mv3) into Chrome with a throwaway
// profile and verifies the actual pipeline:
//   tab capture → offscreen Silero VAD on real speech → pause of a real <audio>
// plus manual resume, mic warning, auto-resume, cancellation, autoplay blocking
// and cleanup.
//
// Usage:  npm run build:e2e && node tests/e2e/make-fixtures.mjs && node tests/e2e/run.mjs
// Env:    CHROME_PATH=<chrome.exe>  HEADFUL=1
import puppeteer from 'puppeteer-core';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');
const EXT = join(root, '.output-e2e', 'chrome-mv3');
const FIXTURES = join(here, 'fixtures');
const CHROME = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 47815;
const MUSIC_URL = `http://localhost:${PORT}/music.html`;
const MEETING_URL = `http://127.0.0.1:${PORT}/meeting.html`; // different host: not a "music" page

if (!existsSync(join(EXT, 'manifest.json'))) throw new Error('Run `npm run build:e2e` first.');
if (!existsSync(join(FIXTURES, 'generated', 'speech.wav'))) throw new Error('Run `node tests/e2e/make-fixtures.mjs` first.');

// ── tiny static server ─────────────────────────────────────────────────────
const TYPES = { '.html': 'text/html', '.wav': 'audio/wav', '.json': 'application/json' };
const server = createServer((req, res) => {
  const p = resolve(FIXTURES, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!p.startsWith(FIXTURES) || !existsSync(p)) return res.writeHead(404).end();
  const body = readFileSync(p);
  const range = req.headers.range?.match(/bytes=(\d+)-(\d*)/);
  const type = TYPES[extname(p)] ?? 'application/octet-stream';
  if (range) {
    const start = Number(range[1]);
    const end = range[2] ? Number(range[2]) : body.length - 1;
    res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${start}-${end}/${body.length}`, 'Accept-Ranges': 'bytes' });
    return res.end(body.subarray(start, end + 1));
  }
  res.writeHead(200, { 'Content-Type': type, 'Accept-Ranges': 'bytes' }).end(body);
});
await new Promise((r) => server.listen(PORT, r));

// ── helpers ────────────────────────────────────────────────────────────────
const results = [];
const metrics = {};
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}
const runStart = Date.now();
const step = (name) => console.log(`\n[${((Date.now() - runStart) / 1000).toFixed(1)}s] ${name}`);
const clickIn = async (page, sel) => {
  await page.bringToFront();
  await page.click(sel);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, { timeout = 10000, interval = 40, label = 'condition' } = {}) {
  const start = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() - start > timeout) throw new Error(`Timed out waiting for ${label}`);
    await sleep(interval);
  }
}

const profiles = [];
async function launch(extraArgs = []) {
  const userDataDir = mkdtempSync(join(tmpdir(), 'pausemate-e2e-'));
  profiles.push(userDataDir);
  return puppeteer.launch({
    executablePath: CHROME,
    headless: !process.env.HEADFUL,
    pipe: true,
    protocolTimeout: 30000,
    enableExtensions: true,
    userDataDir,
    // Puppeteer mutes headless Chrome by default; a muted browser renders no tab
    // audio, so there would be nothing for tabCapture to mirror.
    ignoreDefaultArgs: ['--mute-audio'],
    args: [
      '--no-first-run',
      '--no-default-browser-check',
      '--autoplay-policy=document-user-activation-required', // Chrome's real desktop policy
      // Render audio into a fake output device: capturable, but silent on your speakers.
      ...(process.env.AUDIBLE ? [] : ['--disable-audio-output']),
      ...extraArgs,
    ],
  });
}

let browser;
let diagnostics = async () => null;
try {
  // Chrome only lets automation call tabCapture without a toolbar click when
  // the extension id is allow-listed, so learn the (path-derived) id first.
  browser = await launch();
  const extId = (await browser.installExtension(EXT)).id;
  await browser.close();
  browser = await launch([`--allowlisted-extension-id=${extId}`]);
  check('extension loads in Chrome', (await browser.installExtension(EXT)).id === extId, `id ${extId}`);

  const welcome = await waitFor(async () => (await browser.pages()).find((p) => p.url().endsWith('/welcome.html')), {
    label: 'welcome page',
    timeout: 5000,
  }).catch(() => null);
  check('welcome guide opens on first install', !!welcome);
  if (welcome) {
    const heading = await welcome.waitForSelector('h1', { timeout: 5000 }).then((h) => h.evaluate((n) => n.textContent));
    // What the browser actually assigned (may be '' if the key is taken).
    const commands = await welcome.evaluate(() => chrome.commands.getAll());
    const assigned = commands.find((c) => c.name === 'toggle-monitoring')?.shortcut ?? '';
    console.log('commands:', JSON.stringify(commands));
    const key = await welcome.$eval('kbd', (n) => n.textContent).catch(() => '');
    const text = await welcome.$eval('.steps', (n) => n.textContent ?? '');
    check(
      '   welcome page shows the real shortcut state (never a fake one)',
      assigned ? key === assigned : key === '' && /didn't assign one/.test(text),
      `${heading} · assigned "${assigned}", shown "${key}"`,
    );
    await welcome.close();
  }
  const [blank] = await browser.pages();
  const control = await browser.newPage();
  await control.goto(`chrome-extension://${extId}/options.html`);
  if (blank) await blank.close();
  check('settings page renders', !!(await control.waitForSelector('h1', { timeout: 5000 })));

  const getState = () => control.evaluate(() => chrome.storage.session.get('controller').then((d) => d.controller ?? null));
  const sendBg = (msg) => control.evaluate((m) => chrome.runtime.sendMessage({ target: 'background', ...m }), msg);
  const setSettings = (patch) =>
    control.evaluate(
      (p) => chrome.storage.sync.get('settings').then((d) => chrome.storage.sync.set({ settings: { ...(d.settings ?? {}), ...p } })),
      patch,
    );
  const settingsNow = () => control.evaluate(() => chrome.storage.sync.get('settings').then((d) => d.settings ?? null));
  const offscreenCount = () =>
    control.evaluate(() => chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] }).then((c) => c.length));

  check('defaults: auto-resume OFF', (await settingsNow()) === null || (await settingsNow()).autoResumeEnabled === false);

  // ── music tab ────────────────────────────────────────────────────────────
  step("music tab");
  const music = await browser.newPage();
  await music.goto(MUSIC_URL);
  const st0 = await waitFor(async () => {
    const s = await getState();
    return s && Object.keys(s.musicTabs).length === 1 ? s : null;
  }, { label: 'music tab registration' });
  const musicTabId = Number(Object.keys(st0.musicTabs)[0]);
  check('music tab registered by content scripts', true, `tab ${musicTabId}`);

  await clickIn(music, '#play');
  await waitFor(async () => (await getState())?.musicTabs[musicTabId]?.playing, { label: 'music playing state' });
  check('music playback detected', true);
  const isPaused = () => music.evaluate(() => document.getElementById('a').paused);
  const musicLog = () => music.evaluate(() => window.log);

  // ── meeting tab + start monitoring ───────────────────────────────────────
  step("meeting tab + start monitoring");
  const meeting = await browser.newPage();
  await meeting.goto(MEETING_URL);
  const meetingTabId = await control.evaluate(
    async (exclude) => (await chrome.tabs.query({})).map((t) => t.id).filter((id) => !exclude.includes(id)).pop(),
    [musicTabId, await control.evaluate(() => chrome.tabs.getCurrent().then((t) => t.id))],
  );

  async function startMonitoring() {
    const r = await sendBg({ type: 'START_MONITORING', tabId: meetingTabId });
    const s = await waitFor(async () => {
      const s = await getState();
      return s && s.monitoring !== 'starting' ? s : null;
    }, { label: 'monitoring to start', timeout: 15000 });
    return { r, s };
  }
  const t0 = Date.now();
  const { r: startReply, s: started } = await startMonitoring();
  check('start monitoring → active', started.monitoring === 'active', started.error ?? JSON.stringify(startReply));
  metrics.startupMs = Date.now() - t0;
  if (started.monitoring !== 'active') throw new Error('Cannot continue without capture');

  // Offscreen diagnostics: capture tracks live, VAD listening, playback routed to speakers.
  const offscreenStatus = async (resetPeak = false) => {
    const target = await waitFor(() => browser.targets().find((t) => t.url().endsWith('/offscreen.html')), { label: 'offscreen target' });
    const session = await target.createCDPSession();
    const { result } = await session.send('Runtime.evaluate', {
      expression: `JSON.stringify(globalThis.__pausemateStatus?.(${resetPeak}) ?? null)`,
      returnByValue: true,
    });
    await session.detach();
    return JSON.parse(result.value);
  };
  diagnostics = async () => ({ state: await getState(), offscreen: await offscreenStatus().catch((e) => String(e)) });
  const status = await offscreenStatus(true);
  check(
    'meeting audio routed back to output (user keeps hearing the meeting)',
    status?.engine?.playbackRouted && status.engine.audioContext === 'running' && status.engine.captureTracks.every((t) => t === 'live'),
    JSON.stringify(status?.engine),
  );
  check('Silero VAD loaded locally and listening', status?.engine?.vadListening === true);

  const st1 = await getState();
  check('unrecognised meeting site → mic UNKNOWN (never OFF)', (st1.meetingTabs[meetingTabId]?.mic ?? 'unknown') === 'unknown');

  // ── music playing INSIDE the meeting must not count as speech ────────────
  step("music playing INSIDE the meeting must not count as speech");
  {
    const before = (await getState()).lastSpeechStartAt;
    await clickIn(meeting, '#music-btn');
    let falseStarts = 0;
    let last = before;
    const end = Date.now() + 8000;
    while (Date.now() < end) {
      const s = await getState();
      if (s.lastSpeechStartAt !== last) {
        falseStarts++;
        last = s.lastSpeechStartAt;
      }
      await sleep(100);
    }
    const during = (await offscreenStatus(true)).engine;
    const src = {
      meetingMediaTime: await meeting.evaluate(() => document.getElementById('music').currentTime),
      meetingMediaPaused: await meeting.evaluate(() => document.getElementById('music').paused),
      tab: await control.evaluate((id) => chrome.tabs.get(id).then((t) => ({ audible: t.audible, muted: t.mutedInfo })), meetingTabId),
    };
    console.log('source tab:', JSON.stringify(src));
    await clickIn(meeting, '#stop-music');
    await waitFor(async () => (await getState()).speech === 'silent', { timeout: 5000, label: 'silence' });
    check(
      'captured meeting audio actually reaches playback and the detector',
      during.playbackLevelNow > 0.01 && during.peakInputLevel > 0.01,
      `playback level ${during.playbackLevelNow}, detector input peak ${during.peakInputLevel}`,
    );
    check(
      '8 s of music in the meeting does not trigger speech',
      falseStarts === 0,
      `${falseStarts} false speech start(s), peak speech probability ${during.peakSpeechProbability}`,
    );
    if (await isPaused()) {
      // Restore the precondition for the next phase.
      await setSettings({ micWarningEnabled: false });
      await clickIn(music, '#play');
      await setSettings({ micWarningEnabled: true });
    }
  }

  // ── A. speech → immediate pause; manual resume by default ────────────────
  step("A. speech → immediate pause; manual resume by default");
  let lastSpeech = null;
  const say = async () => {
    const n = await meeting.evaluate(() => window.speechStarts.length);
    await clickIn(meeting, '#say');
    lastSpeech = await waitFor(() => meeting.evaluate((n) => window.speechStarts[n], n), { label: 'speech start' });
    return lastSpeech;
  };
  const speechDone = async () => {
    await waitFor(() => Date.now() > lastSpeech.endAt + 50, { label: 'clip end', timeout: 15000 });
    await waitFor(async () => (await getState()).speech === 'silent', { label: 'speech end', timeout: 6000 });
  };
  {
    const pausesBefore = (await musicLog()).filter((e) => e.ev === 'pause').length;
    const speech = await say();
    const pauseEv = await waitFor(async () => (await musicLog()).filter((e) => e.ev === 'pause')[pausesBefore], {
      label: 'music pause',
      timeout: 6000,
    });
    metrics.pauseLatencyMs = pauseEv.at - speech.onsetAt;
    check('1. speech in meeting pauses music', true, `pause ${metrics.pauseLatencyMs} ms after speech onset`);
    check('   pause happens well before the sentence ends', pauseEv.at < speech.endAt - 3000);
    const s = await getState();
    check('   state: speaking, music paused by PauseMate', s.speech === 'speaking' && s.musicTabs[musicTabId].pausedBy === 'extension');

    await speechDone();
    metrics.speechEndDetectMs = (await getState()).lastSpeechEndAt - speech.endAt;
    await sleep(4000);
    check('2. speech ended, auto-resume OFF → music stays paused', await isPaused(), `speech end detected ${metrics.speechEndDetectMs} ms after audio ended`);
  }

  // Optional: screenshots of the real UI during a live session (SCREENSHOTS=<dir>).
  if (process.env.SCREENSHOTS) {
    const dir = resolve(process.env.SCREENSHOTS);
    for (const [name, url, width] of [
      ['popup', `chrome-extension://${extId}/popup.html`, 348],
      ['settings', `chrome-extension://${extId}/options.html`, 760],
      ['welcome', `chrome-extension://${extId}/welcome.html`, 900],
    ]) {
      const p = await browser.newPage();
      await p.setViewport({ width, height: 700 });
      await p.goto(url);
      for (const scheme of ['light', 'dark']) {
        await p.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }]);
        await sleep(400);
        await p.screenshot({ path: join(dir, `${name}-${scheme}.png`), fullPage: true });
      }
      await p.close();
    }
    console.log('screenshots saved to', dir);
  }

  // ── B. mic UNKNOWN warning on a manual play attempt ──────────────────────
  step("B. mic UNKNOWN warning on a manual play attempt");
  const overlayPresent = () => music.evaluate(() => !!document.querySelector('pausemate-overlay'));
  {
    await clickIn(music, '#play');
    await waitFor(overlayPresent, { label: 'warning overlay', timeout: 3000 });
    check('9. mic UNKNOWN → play attempt held + warning shown', await isPaused());
    await music.keyboard.press('Enter'); // focused button = Cancel (safe default)
    await sleep(300);
    check('   Cancel keeps the music paused', (await isPaused()) && !(await overlayPresent()));

    await clickIn(music, '#play');
    await waitFor(overlayPresent, { label: 'warning overlay again', timeout: 3000 });
    await music.keyboard.press('Tab');
    await music.keyboard.press('Enter'); // Play Anyway
    await waitFor(async () => !(await isPaused()), { label: 'play anyway', timeout: 3000 });
    check('   Play Anyway starts the music', true);
  }

  // ── C. auto-resume is HELD while the mic cannot be verified ──────────────
  step("C. auto-resume is HELD while the mic cannot be verified");
  await setSettings({ autoResumeEnabled: true, autoResumeDelaySec: 2 });
  {
    await say();
    await waitFor(isPaused, { label: 'pause', timeout: 6000 });
    await speechDone();
    await sleep(3000);
    const s = await getState();
    check('auto-resume held while mic is UNKNOWN (no silent playback)', (await isPaused()) && s.notice?.kind === 'held-mic', s.notice?.message);
    await sendBg({ type: 'DISMISS_NOTICE' });
  }

  // ── D. auto-resume after the configured 2 s silence ──────────────────────
  step("D. auto-resume after the configured 2 s silence");
  await setSettings({ micWarningEnabled: false });
  {
    await clickIn(music, '#play');
    await waitFor(async () => !(await isPaused()), { label: 'manual play' });
    await say();
    await waitFor(isPaused, { label: 'pause', timeout: 6000 });
    await speechDone();
    const endAt = (await getState()).lastSpeechEndAt;
    const playsBefore = (await musicLog()).filter((e) => e.ev === 'play' && e.at > endAt).length;
    const playEv = await waitFor(async () => (await musicLog()).filter((e) => e.ev === 'play' && e.at > endAt)[playsBefore], {
      label: 'auto resume',
      timeout: 6000,
    });
    metrics.autoResumeDelayMs = playEv.at - endAt;
    check('3. auto-resume after 2 s of silence', Math.abs(metrics.autoResumeDelayMs - 2000) < 400, `${metrics.autoResumeDelayMs} ms after speech end`);
  }

  // ── E. new speech during the countdown cancels it ────────────────────────
  step("E. new speech during the countdown cancels it");
  {
    await say();
    await waitFor(isPaused, { label: 'pause', timeout: 6000 });
    await speechDone();
    await sleep(800); // inside the 2 s countdown
    const second = await say();
    await waitFor(async () => (await getState()).speech === 'speaking', { label: 'second speech', timeout: 5000 });
    await sleep(2500); // past the original deadline
    check('4. new speech cancels the pending resume', await isPaused());
    await speechDone();
    const endAt = (await getState()).lastSpeechEndAt;
    await waitFor(async () => !(await isPaused()), { label: 'resume after second speech', timeout: 6000 });
    const playAt = (await musicLog()).filter((e) => e.ev === 'play').at(-1).at;
    check('   a fresh countdown resumes after the next silence', playAt - endAt >= 1600, `${playAt - endAt} ms after second end (speech ran until ${second.endAt - endAt} ms rel.)`);
  }

  // ── F. manual user pause is respected ────────────────────────────────────
  step("F. manual user pause is respected");
  {
    await clickIn(music, '#pause');
    await waitFor(async () => (await getState()).musicTabs[musicTabId].pausedBy === 'user', { label: 'user pause state' });
    await say();
    await waitFor(async () => (await getState()).speech === 'speaking', { label: 'speech' });
    await speechDone();
    await sleep(3000);
    check('5/6. music the user paused is never auto-resumed', await isPaused());
  }

  // ── G. Chrome autoplay block is reported honestly ────────────────────────
  step("G. Chrome autoplay block is reported honestly");
  {
    const music2 = await browser.newPage();
    await music2.goto(MUSIC_URL); // never clicked → no user activation
    await waitFor(async () => Object.keys((await getState()).musicTabs).length === 2, { label: 'second music tab' });
    await sendBg({ type: 'RESUME_MUSIC', confirmedMic: true });
    const s = await waitFor(async () => {
      const s = await getState();
      return s.notice ? s : null;
    }, { label: 'notice', timeout: 6000 });
    check('autoplay NotAllowedError → "blocked" notice, not fake success', s.notice.kind === 'blocked-autoplay', s.notice.message);
    await sendBg({ type: 'DISMISS_NOTICE' });
    await music2.close();
  }

  // ── H. stop monitoring releases everything ───────────────────────────────
  step("H. stop monitoring releases everything");
  {
    await sendBg({ type: 'STOP_MONITORING' });
    await waitFor(async () => (await getState()).monitoring === 'stopped', { label: 'stopped' });
    await waitFor(async () => (await offscreenCount()) === 0, { label: 'offscreen closed', timeout: 5000 });
    check('10. stop monitoring → capture + offscreen document released', true);
    const again = await startMonitoring();
    check('   monitoring can be restarted (no stale capture)', again.s.monitoring === 'active', again.s.error ?? '');
    await meeting.close();
    await waitFor(async () => (await getState()).monitoring === 'stopped', { label: 'stopped after tab close' });
    await waitFor(async () => (await offscreenCount()) === 0, { label: 'offscreen closed after tab close', timeout: 5000 });
    check('closing the meeting tab ends the session', true);
  }
} catch (e) {
  check('E2E run completed', false, e instanceof Error ? e.message : String(e));
  console.log('Diagnostics:', JSON.stringify(await diagnostics().catch((err) => String(err)), null, 2));
} finally {
  await browser?.close().catch(() => {});
  server.close();
  for (const p of profiles) rmSync(p, { recursive: true, force: true, maxRetries: 3 });
}

console.log('\nMetrics:', JSON.stringify(metrics, null, 2));
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
