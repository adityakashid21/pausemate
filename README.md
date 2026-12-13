<div align="center">

# PauseMate

**Your music. Your meetings. Automatically balanced.**

PauseMate pauses your music the moment someone starts speaking in an online meeting, and warns you before music plays while your meeting microphone is on.

<img src="docs/images/popup-light.png" alt="PauseMate popup, light theme" width="260">&nbsp;&nbsp;<img src="docs/images/popup-dark.png" alt="PauseMate popup, dark theme" width="260">

[Install](#-install-no-coding-needed) · [Hinglish guide](#-install-guide-hinglish) · [How to use](#-how-to-use) · [FAQ](#-faq--troubleshooting) · [For developers](#-for-developers)

</div>

---

## ✨ What it does

- 🎙️ **Someone speaks → your music pauses.** Typically about 0.2 seconds after they start talking.
- ⏸️ **It stays paused** until *you* press Play. Optionally it can resume by itself after a few seconds of silence.
- 🔴 **Mic safety:** if your meeting microphone is ON, PauseMate stops music from starting and asks you first, so the meeting doesn't hear it.
- 🔒 **Private:** speech detection runs on your own computer. Nothing is recorded, transcribed or uploaded. It never uses your microphone.

**Works with**

| Meetings (in the browser) | Music |
|---|---|
| Google Meet, Zoom (web), Microsoft Teams (web) | YouTube, YouTube Music, Spotify Web Player |
| *Optional:* Webex, Jitsi Meet, Discord, Slack huddles | *Optional:* SoundCloud, Apple Music, Amazon Music, Deezer |
| Any other meeting website (speech detection only) | Any site with normal audio/video, when you allow it |

Works in **Google Chrome, Brave and Microsoft Edge** (version 116 or newer). Meetings must run in a browser tab — the Zoom/Teams desktop apps are not supported.

---

## 📦 Install (no coding needed)

PauseMate is not on the Chrome Web Store, so you install it yourself. It takes about 2 minutes, and you only do it once.

### Step 1 — Download

1. Go to the [**latest release**](https://github.com/adityakashid21/pausemate/releases/latest).
2. Under **Assets**, click the file named **`pausemate-x.x.x-chrome.zip`** to download it.

### Step 2 — Unzip it to a permanent place

1. Open your **Downloads** folder, right-click the zip → **Extract All…** → **Extract**.
2. Move the extracted folder somewhere you won't delete it, for example **`Documents\PauseMate`**.

> ⚠️ **Don't delete or move this folder later.** The browser runs PauseMate from it. If the folder disappears, PauseMate stops working.

### Step 3 — Add it to your browser

| | Chrome | Brave | Edge |
|---|---|---|---|
| **1. Open the extensions page** (type in the address bar) | `chrome://extensions` | `brave://extensions` | `edge://extensions` |
| **2. Turn on Developer mode** | switch at the **top right** | switch at the **top right** | switch in the **left sidebar** |

3. Click **Load unpacked**.
4. Select the **PauseMate folder** from Step 2 — the one that contains a file called `manifest.json` — and click **Select Folder**.
5. A **PauseMate** card appears, and a short welcome guide opens. ✅

### Step 4 — Pin the icon (recommended)

Click the 🧩 puzzle-piece icon in the browser toolbar, then the 📌 pin next to **PauseMate**.

> Already had YouTube, Spotify or a meeting open? **Reload those tabs once** (press F5).

<details>
<summary><b>Updating to a new version</b></summary>

Extensions installed this way don't update automatically.

1. Download the new zip from the [latest release](https://github.com/adityakashid21/pausemate/releases/latest).
2. Extract it **into the same folder as before**, replacing the old files.
3. Go to your extensions page and click the **reload ↻** icon on the PauseMate card.

Keeping the same folder keeps your settings. If you load it from a *different* folder, the browser treats it as a new extension and your settings reset.
</details>

<details>
<summary><b>Uninstalling</b></summary>

Go to your extensions page → PauseMate card → **Remove**. Then you can delete the folder.
</details>

---

## 🗣️ Install guide (Hinglish)

1. **Download:** [latest release](https://github.com/adityakashid21/pausemate/releases/latest) page kholo → **Assets** mein `pausemate-x.x.x-chrome.zip` par click karke download karo.
2. **Unzip:** zip par right-click → **Extract All** → folder ko kisi pakki jagah rakh do (jaise `Documents\PauseMate`). **Ye folder baad mein delete mat karna.**
3. **Browser mein jodo:**
   - Address bar mein likho: Chrome → `chrome://extensions`, Brave → `brave://extensions`, Edge → `edge://extensions`.
   - **Developer mode** ON karo (Chrome/Brave: upar right; Edge: left side).
   - **Load unpacked** dabao → wahi PauseMate folder chuno (jisme `manifest.json` hai) → **Select Folder**.
4. **Pin karo:** toolbar mein 🧩 icon → PauseMate ke aage 📌.
5. **Use kaise karein:** music chalao → meeting tab par jao → **Alt+Shift+P** dabao (ya PauseMate icon → **Start Monitoring**). Ab jab bhi koi bolega, music ruk jaayega. Wapas chalane ke liye khud Play dabao.

---

## 🎧 How to use

1. **Play your music** in a YouTube, YouTube Music or Spotify tab.
2. **Go to your meeting tab** (e.g. Google Meet) and press **Alt+Shift+P** — or click the PauseMate icon → **Start Monitoring**.
   - You'll keep hearing the meeting normally.
   - The browser shows a small "sharing" indicator on the meeting tab — that's PauseMate listening.
3. **When someone speaks, your music pauses.** Press Play yourself when you want it back.
4. **To stop:** press **Alt+Shift+P** again, or click **Stop Monitoring**. Closing the meeting tab also stops it.

> Why do I have to start it on the meeting tab? Browsers only let an extension listen to a tab after you click (or press the shortcut) **on that tab**. It's a privacy protection.

### Settings

Click the PauseMate icon → ⚙ (top right) for all settings.

| Setting | Default | What it does |
|---|---|---|
| **Automatic resume** | Off | Off: music stays paused until you press Play. 1 / 2 / 3 / 5 / 10 s: music resumes by itself after that much silence. New speech cancels the countdown. |
| **Microphone warning** | On | If your meeting mic is ON — or PauseMate can't tell — music won't start until you choose **Play Anyway** or **Cancel**. PauseMate never mutes or unmutes you. |
| **Speech sensitivity** | Balanced | **Low** = fewer accidental pauses. **High** = catches quiet speakers. |
| **Keyboard shortcut** | On | Alt+Shift+P starts/stops monitoring. If settings show "Not set", click **Change shortcut** and pick any key combination. |
| **Meeting reminder** | On | A small reminder in the meeting page when you join a call and PauseMate isn't listening yet. |
| **More sites** | All off | Switch on Webex, Jitsi, Discord, Slack, SoundCloud, Apple Music, Amazon Music or Deezer. The browser asks permission for **that one site only**. |

**Music on any other website?** Open that tab, click the PauseMate icon, and choose **"Let PauseMate control this tab"**. This lasts until that page is reloaded.

---

## ❓ FAQ & troubleshooting

<details>
<summary><b>Is "Developer mode" safe?</b></summary>

Yes. It only lets you load extensions from a folder on your computer, like this one. It doesn't change anything else in your browser. Your browser may occasionally remind you that developer-mode extensions are installed — that's normal for this install method.
</details>

<details>
<summary><b>Does PauseMate record my meetings?</b></summary>

No. A small speech-detection model looks at the meeting sound 32 milliseconds at a time and only decides "someone is speaking" or "nobody is speaking". Audio is never saved, transcribed or sent anywhere, and PauseMate makes no network requests. It also never uses your microphone. The code is all here for anyone to check.
</details>

<details>
<summary><b>Will people in the meeting hear my music?</b></summary>

Only if your microphone picks up your speakers. That's why the **microphone warning** exists: if your meeting mic is ON, PauseMate asks before any music starts. Headphones avoid the problem entirely.
</details>

<details>
<summary><b>Common problems</b></summary>

| Problem | Fix |
|---|---|
| "Open PauseMate while the meeting tab is active" | Click the meeting tab first, then the PauseMate icon (or press the shortcut on that tab). |
| Music tab says "No playable media found" | Press Play once in that tab, or reload it. |
| Microphone shows **UNKNOWN** in Google Meet | Join the call first (not just the waiting screen). If it stays UNKNOWN, Meet's layout may have changed — please [open an issue](https://github.com/adityakashid21/pausemate/issues). |
| Too many accidental pauses | Settings → Speech sensitivity → **Low**. |
| Quiet people don't pause the music | Settings → Speech sensitivity → **High**. |
| Shortcut does nothing | Settings → Keyboard shortcut. If it says "Not set", another extension uses Alt+Shift+P — click **Change shortcut**. |
| "Chrome blocked playback" message | Browsers sometimes block automatic playback in a tab you haven't clicked. Click **Open music tab** and press Play. |
| PauseMate disappeared after a restart | The extension folder was moved or deleted — repeat Step 3 with the folder. |
</details>

---

## 🛠️ For developers

Everything below is for people who want to build PauseMate from source, change it, or contribute.

### Quick start

Requires [Node.js](https://nodejs.org) **22+** and git.

```powershell
git clone https://github.com/adityakashid21/pausemate.git
cd pausemate
npm install
npm run build
```

Then **Load unpacked** the folder **`.output/chrome-mv3`**. After code changes, run `npm run build` again and click reload ↻ on the extension card.

### Commands

| Command | What it does |
|---|---|
| `npm run dev` | Watch mode with hot reload (WXT). If no dev browser opens, use build + Load unpacked. |
| `npm run build` | Production build → `.output/chrome-mv3/` |
| `npm run zip` | Zip for distribution → `.output/pausemate-<version>-chrome.zip` |
| `npm run compile` | TypeScript type-check |
| `npm test` | Unit tests (Vitest) |
| `npm run verify` | Checks the production build: exact permissions, no `<all_urls>`, CSP, VAD assets present, no remote code |
| `npm run check` | compile → test → build → verify (run this before every commit) |
| `npm run test:e2e` | Real-browser end-to-end test (Windows + Chrome) |
| `npm run icons` | Regenerate the PNG icons |

### Tech stack

- **Manifest V3** extension built with [WXT](https://wxt.dev) (Vite), **React 19** and **TypeScript**.
- **Speech detection:** [Silero VAD](https://github.com/snakers4/silero-vad) v5 via [`@ricky0123/vad-web`](https://github.com/ricky0123/vad) on **ONNX Runtime Web**. Model, WASM and worklet are bundled in `vad/`, not loaded from a CDN.
- **Browser APIs:** `tabCapture` + Offscreen document + Web Audio, `chrome.storage`, `chrome.scripting`, `chrome.commands`.

### Architecture

```
 ┌──────────────── Popup / Settings / Welcome (React) ─────┐
 │ start/stop · pause/resume · live status · settings      │
 └───────────────┬───────────────────────▲─────────────────┘
      messages   │                       │ chrome.storage.session (live state)
 ┌───────────────▼───────────────────────┴─────────────────┐
 │ Background service worker — the controller              │
 │  pure state machine (lib/controller/machine.ts)         │
 │  + effects: tabCapture, offscreen, tab messages,        │
 │    shortcut, reminder, optional-site registration       │
 └──┬──────────────────┬──────────────────────┬────────────┘
    │ stream id,       │ pause / resume /     │ MIC_STATE
    │ timers           │ guard state          │
 ┌──▼────────────────┐ ┌▼──────────────────┐ ┌▼───────────────────────┐
 │ Offscreen doc     │ │ Music tabs        │ │ Meeting tabs           │
 │ getUserMedia(tab) │ │ bridge (isolated) │ │ mic adapters per site  │
 │ → speakers        │ │   ⇅ CustomEvents  │ │ MutationObserver       │
 │ → clone → Silero  │ │ engine (MAIN)     │ │ → MIC ON/OFF/UNKNOWN   │
 │ SPEECH_START/END  │ │ site adapters     │ │ + call reminder        │
 │ resume countdown  │ │ + warning dialog  │ └────────────────────────┘
 └───────────────────┘ └───────────────────┘
```

| Part | Where | Notes |
|---|---|---|
| **Controller** | `src/entrypoints/background.ts`, `src/lib/controller/machine.ts` | All rules live in a **pure** reducer: `reduce(state, event, settings, now) → { state, effects }`. State is persisted in `chrome.storage.session` because the service worker can be suspended at any time. Events are serialized through one queue; effects run before the state write so a pause is never delayed. |
| **Audio engine** | `src/entrypoints/offscreen/`, `src/lib/audio/` | Consumes the tab-capture stream. Routes it back to the speakers (a captured tab is otherwise muted). Feeds a **cloned** stream to Silero with `pauseStream`/`resumeStream` as no-ops, so the detector can never stop the meeting audio. Runs the auto-resume countdown (service-worker timers aren't reliable). Offscreen reason `USER_MEDIA`; a 20 s heartbeat keeps the worker warm. |
| **Music control** | `src/lib/music/` | `engine.ts` runs in the page's **MAIN world** at `document_start` and hooks `HTMLMediaElement.prototype.play` — that's how it sees Spotify's player, which never enters the DOM. It records **who** caused each play/pause (PauseMate vs. the user), which is how user intent is respected. `bridge.ts` relays to the service worker and shows the warning dialog in a closed shadow root. |
| **Mic detection** | `src/lib/meeting/` | Per-site adapters find the mic button. Locale-independent signals first (Meet `data-is-muted`, Teams `data-state`, Discord `aria-checked`, keyboard-shortcut hints), then English labels. Anything unclear → **UNKNOWN**, never a guessed OFF. |
| **Message contracts** | `src/lib/messages.ts`, `src/lib/types.ts` | Every cross-context message is a typed union with a `target`. |

### State machine rules (all unit-tested)

- `SPEECH_START` cancels any pending resume and pauses **only music that is playing right now** (the tab decides, not a cached guess).
- `SPEECH_END` with auto-resume **off** does nothing — music stays paused.
- With auto-resume **on**, `SPEECH_END` starts the countdown; new speech cancels it; a fresh countdown starts after the next speech.
- Only tabs PauseMate paused (`pausedBy: 'extension'`) are ever auto-resumed. A user pause (in the page or via the popup) cancels the countdown and is never overridden.
- Auto-resume is **held** (with a notice) when the mic warning applies.
- A rejected `play()` (`NotAllowedError`) is reported as blocked, never as success.
- One monitoring session at a time. Stop, meeting-tab close or capture loss cancels timers and closes the offscreen document. The meeting tab is never treated as a music tab.

### Project structure

```
src/
  entrypoints/
    background.ts              controller + effect executor
    offscreen/                 audio engine host
    popup/  options/  welcome/ React UIs
    meeting.content.ts         mic monitor + call reminder
    music-engine.content.ts    MAIN-world media engine
    music-bridge.content.ts    isolated-world bridge
  lib/
    controller/machine.ts      the rules (pure)
    audio/                     MeetingAudioEngine, VAD tuning
    meeting/                   mic adapters + pure label parsing
    music/                     engine, site adapters, play guard, bridge, dialog
    sites.ts                   supported + optional site lists
    platforms.ts               URL → platform/site detection
    messages.ts types.ts settings.ts commands.ts
  ui/                          shared theme, hooks, components
tests/                         unit tests
tests/e2e/                     real-browser test (fixtures + runner)
scripts/                       icons, build verifier, E2E build
docs/MANUAL_TESTING.md         checklist for real Meet / YouTube / Spotify
```

### Adding a site

| You want to add… | Change |
|---|---|
| An **always-on** music site | Pattern in `MUSIC_MATCHES` (`src/lib/sites.ts`) → id in `MusicSiteId` (`types.ts`) → detection + display name in `platforms.ts` → adapter in `src/lib/music/adapters.ts` → cases in `tests/platforms.test.ts`. |
| An **optional** site (permission asked on demand) | Entry in `EXTRA_SITES` (`src/lib/sites.ts`) → map its id in `EXTRA_MEETINGS` / `EXTRA_MUSIC` (`platforms.ts`) → adapter. Registration and the Settings switch happen automatically. |
| **Mic detection** for a meeting site | Adapter in `src/lib/meeting/adapters.ts`. Put any new attribute/label rules in `micInterpret.ts` with tests in `tests/micInterpret.test.ts`. When in doubt, return UNKNOWN. |

Prefer optional sites over always-on ones: every always-on site adds a permission warning for every user.

### Testing

- **Unit tests** (`npm test`, 101 tests) cover the state machine, play guard, mic-label parsing, site detection and settings.
- **E2E test** (`npm run test:e2e`) builds a test variant that also treats `http://localhost` as a music site (written to `.output-e2e/`, never shipped). It generates speech with Windows' built-in text-to-speech plus synthesized music, and drives your installed Chrome with a throwaway profile. Audio goes to a fake output device, so your speakers stay silent. Options: `AUDIBLE=1`, `HEADFUL=1`, `CHROME_PATH=…`, `SCREENSHOTS=<dir>`.
- **Manual checklist** for live sites: [docs/MANUAL_TESTING.md](docs/MANUAL_TESTING.md).

Latest E2E results (29/29 checks):

| Measurement | Result |
|---|---|
| Speech onset → music paused | ~160 ms |
| Speech audio ends → speech-end detected | ~770 ms (600 ms silence window) |
| Auto-resume with 2 s setting | ~2005 ms after speech end |
| 8 s of music inside the meeting | 0 false speech detections |

### Publishing a release (maintainers)

Non-developers install from GitHub Releases, so each release needs the zip attached:

```powershell
npm version minor --no-git-tag-version   # bump the version in package.json
npm run check
npm run zip
gh release create v1.1.0 .output/pausemate-1.1.0-chrome.zip --title "PauseMate 1.1.0" --notes "What changed…"
```

---

## 🔐 Permissions & privacy

| Permission | Why |
|---|---|
| `tabCapture` | Hear the meeting tab's **output** (other people), for speech detection. |
| `activeTab` | The browser only allows capture after you click PauseMate (or press the shortcut) on the meeting tab. Also used for "Let PauseMate control this tab". |
| `offscreen` | A hidden page to process audio (service workers can't). |
| `scripting` | Run the music/mic scripts on optional sites you switch on, and in tabs that were already open at install. |
| `storage` | Your settings, and the live session state (kept in memory). |
| Site access | Meet, Zoom, Teams, YouTube, YouTube Music, Spotify. **Optional sites are only granted when you switch them on.** |

Not requested: microphone, access to all websites, browsing history, notifications.

The extension's security policy adds `'wasm-unsafe-eval'` so the bundled speech model can run. It allows WebAssembly only — no JavaScript `eval`, no remote code. `npm run verify` checks all of this on every build.

---

## ⚠️ Known limitations

- **Browser meetings only** — the Zoom/Teams desktop apps can't be heard by a browser extension.
- **Short delay:** speech is detected in 32 ms steps plus processing; ~160 ms measured. Speech-end needs ~0.6 s of silence, so auto-resume comes ~0.7 s after your chosen delay.
- **Singing** shared inside a meeting can count as speech. Instrumental music doesn't.
- **Mic detection depends on each site's buttons.** A redesign can make it show UNKNOWN (PauseMate then warns instead of guessing). Zoom/Teams labels beyond their state attributes are read in English. Optional meeting sites are **beta**.
- **Not yet verified on live sites:** mic detection and the YouTube/Spotify controls have been unit-tested and the media engine tested end-to-end on local pages. They haven't been run against the live sites — please use [docs/MANUAL_TESTING.md](docs/MANUAL_TESTING.md) and report issues.
- **Autoplay:** browsers may block auto-resume in a music tab you never clicked; PauseMate tells you.
- **Echo:** while monitoring, PauseMate plays the meeting's sound instead of the tab. Browser echo cancellation normally still works — check once that others don't hear an echo.
- **One meeting at a time.** Generic sites must be re-allowed after each page reload.

---

<div align="center">

Found a bug or have an idea? [Open an issue](https://github.com/adityakashid21/pausemate/issues).

</div>
