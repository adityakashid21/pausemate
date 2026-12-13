# PauseMate — manual testing checklist

Use this with **real** Google Meet, YouTube and Spotify sessions. The automated tests cover the logic (unit) and the audio pipeline on local pages (E2E). This checklist confirms the live-site adapters on your machine.

**Setup:**
- Build and load `.output/chrome-mv3` (see README).
- Have a second person or a second device join the meeting, so there is someone to speak.
- Reload any meeting/music tabs that were open before you loaded the extension.

Tick each box. Note your Chrome version and the date.

Chrome version: ________ Date: ________

## A. Install & basics
- [ ] Extension loads without errors on `chrome://extensions` (no red "Errors" button).
- [ ] Popup opens. Shows *Inactive*, *No music tabs*, *No active meeting detected*.
- [ ] ⚙ opens the settings page. Automatic resume is **Off**, Microphone warning is **On**.

## B. Music detection
- [ ] YouTube: play a video. Popup → Music: **Playing**, tab listed as *YouTube · <title>*.
- [ ] YouTube: hovering thumbnails on the home page (muted previews) does **not** show Playing.
- [ ] YouTube Music: play a song → Playing.
- [ ] Spotify Web Player: play a song → Playing. Pause in Spotify → Paused.
- [ ] Popup **Pause Music** pauses all of them; **Resume Music** resumes the most recent one.

## C. Monitoring (Google Meet)
- [ ] Join a Meet call. With the **Meet tab in front**, open popup → **Start Monitoring** → Status **Active**, Platform **Google Meet**.
- [ ] You still hear the other participant normally (no silence, no obvious delay).
- [ ] The other participant does **not** hear an echo of themselves.
- [ ] Clicking Start again does not create a second session.
- [ ] Start Monitoring on a YouTube tab is disabled with a hint to use the meeting tab.

## D. Speech → instant pause (manual resume default)
- [ ] Music playing in YouTube. The other person speaks → music pauses within a fraction of a second. Popup shows Speech **Speaking**, Music **Paused by PauseMate**.
- [ ] Music stays paused when they stop talking (wait 15 s).
- [ ] Press Play in YouTube yourself → music plays (no warning if your mic is OFF).
- [ ] Two music tabs playing (YouTube + Spotify) → both pause on speech.
- [ ] A tab you paused yourself before the speech is **not** resumed later.
- [ ] Background noise on their side (typing, fan) does not pause music. If it does, try Sensitivity → Low.

## E. Auto-resume (optional)
- [ ] Popup → Automatic resume **2s**.
- [ ] Speech pauses music. Silence → music resumes ~2–3 s after the last word.
- [ ] They speak again during the countdown → music stays paused, and resumes ~2 s after they stop.
- [ ] During a countdown, you press Pause in YouTube → it is **never** auto-resumed.
- [ ] Try 1s, 5s, 10s. Delays match.
- [ ] Set back to **Off** → no auto-resume.

## F. Microphone warning (Google Meet)
- [ ] Unmute in Meet → popup MICROPHONE shows **MIC ON**. Mute → **MIC OFF**. Updates within ~1 s.
- [ ] Mic ON, press Play in YouTube → music is stopped immediately. Warning: "Your meeting microphone is currently ON…" with **Play Anyway / Cancel**.
- [ ] Cancel → stays paused. Play Anyway → plays.
- [ ] Mic OFF, press Play → plays with no warning.
- [ ] Mic ON + auto-resume ON: after speech, music is **not** auto-resumed. Popup shows "Auto-resume held: your meeting microphone is ON."
- [ ] Mic ON, popup **Resume Music** → popup asks for confirmation first.
- [ ] Settings → Microphone warning off → no warnings.
- [ ] PauseMate never changes your mute state.

## G. Zoom web / Teams web (if available)
- [ ] Zoom web client (`app.zoom.us/wc/...`): MIC ON/OFF follows the mute button; before joining audio it shows MIC OFF.
- [ ] Teams web: MIC ON/OFF follows the mute button.
- [ ] Speech in either pauses music.
- [ ] An unsupported meeting site: monitoring works, mic shows **MIC STATUS UNKNOWN**, and play attempts show the "couldn't verify" warning.

## H. Autoplay
- [ ] Auto-resume ON. Open a fresh YouTube tab via a link, without clicking in it; let it get paused by speech. If Chrome blocks the resume, the popup says so and **Open music tab** switches to it.

## I. Stop & cleanup
- [ ] **Stop Monitoring** → Inactive; the "sharing" indicator on the Meet tab disappears; meeting audio continues normally.
- [ ] Start again → works.
- [ ] Close the Meet tab while monitoring → popup shows Inactive.
- [ ] `chrome://extensions` → PauseMate → no offscreen.html under "Inspect views" after stopping.

## J. Shortcut, reminder, welcome
- [ ] Fresh install opens the welcome guide; it shows the real shortcut (or says none is set).
- [ ] Settings → Keyboard shortcut shows **Alt+Shift+P** (or "Not set" → Change shortcut works).
- [ ] On the Meet tab, press the shortcut → Active. Press again → Inactive.
- [ ] Press it on a YouTube tab → in-page message "This is a music tab…", monitoring does not start.
- [ ] Turn the shortcut toggle off → pressing it does nothing.
- [ ] Join a Meet call without monitoring → reminder appears once in the meeting page. Reload page → not shown again for that meeting. Toggle off → never shown.

## K. More sites
- [ ] Settings → More sites → switch on SoundCloud → browser asks for soundcloud.com only. Open SoundCloud, play → popup lists it as SoundCloud.
- [ ] Speech pauses SoundCloud music. Repeat for any of Apple Music / Amazon Music / Deezer you use.
- [ ] Switch on Discord / Slack / Webex / Jitsi, join a call → popup shows the platform and MIC ON/OFF (or UNKNOWN — note which).
- [ ] Discord: outside a voice channel there are no reminders or mic warnings.
- [ ] Switch a site off → permission removed; after reloading that tab PauseMate no longer runs there.
- [ ] Popup on a not-yet-enabled site shows "Enable <site>".

## L. Privacy spot-check
- [ ] DevTools of offscreen.html (while monitoring) → Network tab shows **no requests** besides local `chrome-extension://` files.
- [ ] Chrome never asks for microphone permission.
