# PauseMate

**Your music. Your meetings. Automatically balanced.**

PauseMate is a Chrome extension that pauses your music the moment someone starts speaking in an online meeting — and warns you before music plays while your meeting microphone is on.

- Works with a meeting running **in a Chrome tab**: Google Meet, Zoom (web client), Microsoft Teams (web). Any other browser-based meeting site works for speech detection, with microphone status shown as *unknown*.
- Controls music on **YouTube, YouTube Music and Spotify Web Player**, plus any site with standard `<audio>`/`<video>` when you allow it.
- Speech detection runs **locally** (Silero VAD). Nothing is recorded, saved, transcribed or uploaded.

---

## 1. Install it in Chrome (5 minutes)

You need [Node.js](https://nodejs.org) 22 or newer (`node -v` to check).

```powershell
cd A:\codes\pusemate
npm install
npm run build
```

Then load it into Chrome:

1. Open `chrome://extensions` in Chrome.
2. Turn on **Developer mode** (switch, top right).
3. Click **Load unpacked**.
4. Select this folder: **`A:\codes\pusemate\.output\chrome-mv3`**
5. Pin PauseMate: click the puzzle-piece icon in the toolbar → pin icon next to PauseMate.

After changing code, run `npm run build` again and press the **reload** ↻ button on the PauseMate card in `chrome://extensions`. Reload any already-open meeting/music tabs as well.

## 2. How to use it

1. Open your meeting (e.g. Google Meet) in a Chrome tab.
2. Open YouTube / YouTube Music / Spotify in another tab and start your music.
3. **Switch to the meeting tab** and press **Alt+Shift+P** — or click the PauseMate icon → **Start Monitoring**.
   *Chrome only lets an extension capture a tab's audio after you click the extension while that tab is in front — that's why this step happens on the meeting tab.*
4. You'll keep hearing the meeting normally. Chrome shows a small "this tab is being shared" indicator on the meeting tab — that's PauseMate listening.
5. When someone speaks, your music pauses immediately. **It stays paused** until you press Play yourself.
6. Press **Stop Monitoring** (or Alt+Shift+P again) any time. Closing the meeting tab stops it too.

On first install a short **welcome guide** opens. If you join a call without monitoring, PauseMate shows a small **reminder** in the meeting page (once per meeting).

### Settings

Popup → *Settings*, or the ⚙ icon for the full settings page.

| Setting | Default | What it does |
|---|---|---|
| Automatic resume | **Off** | Off: music stays paused after speech until *you* press Play. 1 / 2 / 3 / 5 / 10 s: resume after that much silence. New speech during the countdown cancels it. |
| Microphone warning | On | Before music starts, checks your meeting mic. If it's ON — or can't be verified — playback is held and you choose **Play Anyway** or **Cancel**. PauseMate never mutes/unmutes you. |
| Speech sensitivity | Balanced | Low = fewer false pauses; High = catches quiet speakers. |
| Keyboard shortcut | On | Alt+Shift+P on the meeting tab starts/stops monitoring. If the settings page shows "Not set", another extension took the key — click **Change shortcut**. |
| Meeting reminder | On | Small in-page reminder when you join a call and monitoring is off. |
| More sites | All off | Webex, Jitsi Meet, Discord, Slack huddles (mic status is beta) and SoundCloud, Apple Music, Amazon Music, Deezer. Switching one on asks the browser for access to **that site only**; switching off removes it. |

### Music on other websites

The sites under **Settings → More sites** work automatically once switched on. On any other site with `<audio>`/`<video>` (SoundCloud, Bandcamp, a podcast player…), open the PauseMate popup on that tab and click **"Let PauseMate control this tab"**. This uses Chrome's `activeTab` permission, so PauseMate never needs access to every website. It applies until that page is reloaded.

---

## 3. Development

| Command | What it does |
|---|---|
| `npm install` | Installs dependencies and generates WXT types. |
| `npm run dev` | Starts WXT in watch mode with hot reload (opens a dev Chrome when your Chrome version allows it; otherwise use build + Load unpacked). |
| `npm run build` | Production build → `.output/chrome-mv3/` |
| `npm run compile` | TypeScript type-check. |
| `npm test` | Unit tests (Vitest) — state machine, play guard, mic parsing, platforms, settings. |
| `npm run verify` | Checks the production build: exact permissions, no `<all_urls>`, CSP, VAD assets present, no remote/CDN code. |
| `npm run check` | All of the above in order. |
| `npm run test:e2e` | Real-browser end-to-end test (see below). |
| `npm run zip` | Zip for the Chrome Web Store. |
| `npm run icons` | Regenerate PNG icons. |

### Real-browser end-to-end test

`npm run test:e2e` builds a **test variant** of the extension (adds `http://localhost` as a "music" site; written to `.output-e2e/`, never to the production build), generates speech with Windows' built-in text-to-speech plus synthesized music, and drives your installed Chrome with a throwaway profile:

real tab capture → offscreen Silero VAD on real speech → real `<audio>` pause, then manual resume, mic warning via the in-page dialog, held/actual auto-resume, countdown cancellation, autoplay blocking and cleanup.

Audio is rendered to a fake output device (`--disable-audio-output`), so nothing plays through your speakers. Set `AUDIBLE=1` to hear it, `HEADFUL=1` to watch, `CHROME_PATH` for a different Chrome. Latest results (29/29 checks):

| Measurement | Result |
|---|---|
| Speech onset → music paused | **~160 ms** |
| Speech audio ends → speech-end detected | ~770 ms (600 ms silence window + frame/processing) |
| Auto-resume with 2 s setting | ~2010 ms after speech end |
| 8 s of music inside the meeting | 0 false speech detections |

> The E2E test needs Windows (for the TTS voice) and Chrome ≥ 126. It deliberately uses `--allowlisted-extension-id`, because automation can't click the toolbar icon to grant `activeTab`.

---

## 4. Architecture

```
 ┌──────────────── Popup / Settings (React) ───────────────┐
 │ start/stop · pause/resume · live status · settings      │
 └───────────────┬───────────────────────▲─────────────────┘
      messages   │                       │ chrome.storage.session (live state)
 ┌───────────────▼───────────────────────┴─────────────────┐
 │ Background service worker — the controller              │
 │  pure state machine (lib/controller/machine.ts)         │
 │  + effect executor: tabCapture, offscreen, tab messages │
 └──┬──────────────────┬──────────────────────┬────────────┘
    │ stream id,       │ pause / resume /     │ MIC_STATE
    │ timers           │ guard state          │
 ┌──▼────────────────┐ ┌▼──────────────────┐ ┌▼───────────────────────┐
 │ Offscreen doc     │ │ Music tabs        │ │ Meeting tabs           │
 │ getUserMedia(tab) │ │ bridge (isolated) │ │ mic adapters:          │
 │ → speakers        │ │   ⇅ CustomEvents  │ │ Meet / Zoom / Teams    │
 │ → clone → Silero  │ │ engine (MAIN)     │ │ MutationObserver       │
 │ SPEECH_START/END  │ │ YouTube, YT Music,│ │ → MIC ON/OFF/UNKNOWN   │
 │ resume countdown  │ │ Spotify, generic  │ └────────────────────────┘
 └───────────────────┘ └───────────────────┘
```

**Background service worker** (`src/entrypoints/background.ts`) — owns state, persisted in `chrome.storage.session` so it survives Chrome suspending the worker. Every event goes through one serialized queue into the pure reducer `reduce(state, event, settings, now) → { state, effects }`. Effects run right after the reducer, so a speech pause isn't delayed by storage writes.

**Offscreen document** (`src/entrypoints/offscreen/`, `src/lib/audio/meetingAudioEngine.ts`) — consumes the tab-capture stream ID with `getUserMedia({ chromeMediaSource: 'tab' })`.
- Chrome stops playing a captured tab's audio itself, so the stream is routed back through an `AudioContext` to the speakers — you keep hearing the meeting.
- A **cloned** stream feeds `MicVAD` (Silero v5, 32 ms frames) with `pauseStream`/`resumeStream` overridden as no-ops, so the detector can never stop the meeting tracks.
- `onSpeechStart` (first confident frame) sends `SPEECH_START` immediately.
- The auto-resume countdown also runs here: service-worker timers are unreliable because the worker can be suspended. The worker keeps a backup timer and an overdue check, and stale timer tokens are ignored.
- Offscreen reason is `USER_MEDIA` (no 30-second idle shutdown like `AUDIO_PLAYBACK`). A 20 s heartbeat keeps the worker warm while monitoring, so pauses never wait for a cold start.

**Music content scripts**
- `music-engine` runs in the page's **MAIN world** at `document_start`. It hooks `HTMLMediaElement.prototype.play` to see every media element — including Spotify's, which is never attached to the DOM — and tracks *who* caused each play/pause (PauseMate vs. the user). That's how user intent is respected.
- `music-bridge` (isolated world) talks to the service worker and shows the warning dialog in a closed shadow root.
- Site adapters (`src/lib/music/adapters.ts`) use standard media APIs first. YouTube ignores muted hover previews. Spotify prefers its own play/pause button (keeps its player state consistent) and falls back to the media element.

**Meeting content scripts** (`src/lib/meeting/`) — per-platform adapters find the mic toggle and read locale-independent signals first:
- Google Meet: `data-is-muted` and the Ctrl+D shortcut in the label.
- Teams: `data-state` and Ctrl+Shift+M.
- Then English labels ("Turn off microphone", "Unmute", …).

Unreadable → **UNKNOWN**, never a guessed OFF. Runs in all frames because Zoom's web client lives in an iframe.

### State machine rules (all unit-tested)

- `SPEECH_START` cancels any pending resume and pauses **only music that is playing right now** (the tab decides, not a stale cache).
- `SPEECH_END` with auto-resume **off** does nothing — music stays paused.
- `SPEECH_END` with auto-resume **on** starts the countdown; new speech cancels it; a fresh countdown starts after the next speech.
- Only tabs PauseMate itself paused (`pausedBy: 'extension'`) are ever auto-resumed. A manual pause (in the page or via the popup) cancels the countdown and is never overridden.
- Auto-resume is **held** (with a notice) when the mic warning applies — PauseMate never silently starts music while your mic is on or unverifiable.
- If Chrome rejects `play()` with `NotAllowedError`, PauseMate shows "Chrome blocked playback — open the music tab and press Play" with a button to open that tab. It never claims success.
- One monitoring session at a time. Stopping, closing the meeting tab, or losing the capture cancels timers and releases the stream. The offscreen document is closed.
- The meeting tab is never treated as a music tab.

---

## 5. Permissions — and why

| Permission | Why |
|---|---|
| `tabCapture` | Read the meeting tab's **output** audio for speech detection. |
| `activeTab` | Chrome requires you to invoke the extension on the meeting tab before it can be captured; also lets you opt a generic music site in. |
| `offscreen` | A hidden document is needed to process audio (service workers have no audio APIs). |
| `scripting` | Inject the media controller into a generic site you opted in, and into already-open tabs right after install. |
| `storage` | Settings (sync) and live session state (session, in memory). |
| Host access: `meet.google.com`, `*.zoom.us`, `teams.microsoft.com`, `teams.live.com`, `teams.cloud.microsoft`, `www.youtube.com`, `music.youtube.com`, `open.spotify.com` | Read meeting mic state; control music. Nothing else. |
| **Optional** host access (not granted at install): `*.webex.com`, `meet.jit.si`, `discord.com`, `app.slack.com`, `soundcloud.com`, `music.apple.com`, `music.amazon.*` (5 domains), `www.deezer.com` | Requested one site at a time, only when you switch it on in Settings → More sites. |
| `commands` (manifest key, not a permission) | The Alt+Shift+P shortcut. Pressing it gives the same one-tab `activeTab` grant as clicking the icon. |

Not requested: microphone, `<all_urls>`, `tabs`, history, network interception, notifications.

**CSP**: `script-src 'self' 'wasm-unsafe-eval'`. `wasm-unsafe-eval` lets the bundled ONNX Runtime compile its WebAssembly. It does **not** allow JavaScript `eval` or remote code. All JS, WASM, the ONNX model and the audio worklet are bundled in `vad/` and checked by `npm run verify`.

## 6. Privacy

- Meeting audio is analysed in memory, 32 ms at a time, by a speech/no-speech model. Only "speech started/ended" events leave the audio engine.
- No recording, no storage of audio, no transcription, no network requests, no analytics.
- PauseMate never accesses your microphone — it only hears what the meeting tab plays.
- Settings sync via your Chrome profile. Session state lives in memory and is cleared when Chrome closes.

## 7. Known limitations

- **Browser meetings only.** The native Zoom/Teams desktop apps can't be captured by a Chrome extension.
- **Processing latency.** Detection needs at least one 32 ms frame plus model inference and messaging. Measured ~160 ms from speech onset to paused music in the E2E test. Very quiet or heavily accented first syllables may add a frame or two.
- **Speech end.** Detected after ~600 ms of silence, so auto-resume happens about *delay + 0.7 s* after the last word.
- **Singing / vocal music inside the meeting** (e.g. someone shares a song) can be detected as speech. Instrumental music isn't (0 detections in 8 s of test music).
- **Mic detection depends on the meeting sites' UI.**
  - The adapters rely on accessibility labels and attributes those sites use today.
  - A redesign can make the state UNKNOWN (PauseMate then warns rather than guessing).
  - Zoom and Teams labels are matched in English beyond their shortcut/state attributes.
- **Not verified against live sites in this build.** The meeting adapters and the YouTube/Spotify adapters haven't been exercised against the live sites (that needs real accounts and meetings). Their logic is unit-tested and the media engine is E2E-tested on real `<audio>`. Use [docs/MANUAL_TESTING.md](docs/MANUAL_TESTING.md) to confirm on your setup. Spotify is the most likely to need adjustment.
- **Autoplay.** Chrome may block auto-resume in a tab you never clicked. PauseMate reports this instead of pretending.
- **Optional sites are beta.** Their mic detection reads button labels (Discord: its mute switch) and was written without access to live calls on those platforms — expect UNKNOWN if a site differs. Turning a site off stops PauseMate there after the tab is reloaded.
- **Keyboard shortcut** may be unassigned if another extension already uses Alt+Shift+P; the settings page and welcome guide show the real state.
- **Generic sites** must be opted in per page load ("Let PauseMate control this tab").
- **One meeting at a time.**
- **Echo cancellation.** While monitoring, the meeting's sound is played by PauseMate's audio engine instead of the tab. Chrome's echo cancellation normally still works because the sound is still Chrome's output — confirm in your first real call that others don't hear an echo.

## 8. Project structure

```
src/
  entrypoints/
    background.ts              service worker: controller + effect executor
    offscreen/                 audio engine host (capture, VAD, countdown)
    popup/                     React popup
    options/                   React settings page
    welcome/                   first-install guide
    meeting.content.ts         mic monitor (Meet / Zoom / Teams)
    music-engine.content.ts    MAIN-world media engine
    music-bridge.content.ts    isolated-world bridge + warning UI
  lib/
    controller/machine.ts      pure state machine (the rules)
    audio/                     MeetingAudioEngine, VAD tuning
    meeting/                   mic adapters + pure label interpretation
    music/                     engine, adapters, play guard, bridge, overlay
    messages.ts types.ts       typed message contracts and domain types
    platforms.ts sites.ts settings.ts commands.ts
  ui/                          shared theme, hooks, components
tests/                         Vitest unit tests
tests/e2e/                     real-browser E2E (fixtures, runner)
scripts/                       icons, build verification, E2E build
docs/MANUAL_TESTING.md         checklist for real Meet / YouTube / Spotify
```

## 9. Troubleshooting

| Symptom | Fix |
|---|---|
| "Chrome needs you to open PauseMate while the meeting tab is active" | Click the meeting tab first, then the PauseMate icon, then Start. |
| Music tab shows "No playable media found" | Start playing once, or reload the tab (needed for tabs opened before installing). |
| Mic shows UNKNOWN in Meet | Make sure you've joined the call (not the lobby). If it persists, the site's UI changed — please report it. |
| Too many false pauses | Settings → Sensitivity → Low. |
| Pauses miss quiet speakers | Settings → Sensitivity → High. |
| Debug the audio engine | `chrome://extensions` → PauseMate → "Inspect views: offscreen.html" → Console → `__pausemateStatus()` |
