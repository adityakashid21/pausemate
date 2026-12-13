import { AUTO_RESUME_DELAYS, DEFAULT_SETTINGS, type Sensitivity } from '@/lib/types';
import { EXTRA_SITES, type ExtraSite } from '@/lib/sites';
import { Logo, Segmented, Switch } from '@/ui/components';
import { useExtraSites, useSettings, useShortcut } from '@/ui/hooks';

const SENSITIVITY_HELP: Record<Sensitivity, string> = {
  low: 'Fewest false pauses. Very quiet or distant speakers may be missed.',
  balanced: 'Recommended. Reacts to normal speech, ignores most background noise.',
  high: 'Reacts to quiet speech too. Expect occasional pauses from noise.',
};

export function App() {
  const [raw, update] = useSettings();
  const s = raw ?? DEFAULT_SETTINGS;
  const shortcut = useShortcut();
  const sites = useExtraSites();
  // Brave/Edge accept chrome:// and redirect to their own scheme.
  const openShortcuts = () => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });

  return (
    <main className="page">
      <header className="page-header">
        <Logo size={32} />
        <div>
          <h1>PauseMate settings</h1>
          <p className="muted">Your music. Your meetings. Automatically balanced.</p>
        </div>
      </header>

      <section className="group" aria-labelledby="g-resume">
        <div className="group-head">
          <div>
            <h2 id="g-resume">Automatic music resume</h2>
            <p className="muted">
              Off by default: when someone stops speaking your music stays paused until you press Play. Turn this on to resume
              automatically after a period of silence. New speech during the countdown cancels it.
            </p>
          </div>
          <Switch
            label="Automatic music resume"
            checked={s.autoResumeEnabled}
            onChange={(v) => update({ autoResumeEnabled: v })}
          />
        </div>
        <div className="field">
          <span className="field-label">Silence delay</span>
          <Segmented
            label="Silence delay before resuming"
            value={s.autoResumeDelaySec}
            disabled={!s.autoResumeEnabled}
            options={AUTO_RESUME_DELAYS.map((d) => ({ value: d, label: `${d} second${d === 1 ? '' : 's'}` }))}
            onChange={(v) => update({ autoResumeDelaySec: v })}
          />
        </div>
        <p className="note">
          Only music that PauseMate paused, and that was playing beforehand, is ever resumed. Music you paused yourself is never
          touched. If Chrome blocks automatic playback, PauseMate tells you instead of pretending it worked.
        </p>
      </section>

      <section className="group" aria-labelledby="g-mic">
        <div className="group-head">
          <div>
            <h2 id="g-mic">Microphone warning</h2>
            <p className="muted">
              Before music starts, PauseMate checks your meeting microphone. If it is ON — or cannot be verified — playback is held
              and you choose Play Anyway or Cancel. PauseMate never mutes or unmutes your microphone.
            </p>
          </div>
          <Switch
            label="Microphone warning"
            checked={s.micWarningEnabled}
            onChange={(v) => update({ micWarningEnabled: v })}
          />
        </div>
        <p className="note">
          Supported: Google Meet, Zoom (web client) and Microsoft Teams (web). Other sites report “Microphone status unknown”.
        </p>
      </section>

      <section className="group" aria-labelledby="g-sens">
        <h2 id="g-sens">Speech detection sensitivity</h2>
        <div className="field">
          <Segmented
            label="Speech detection sensitivity"
            value={s.sensitivity}
            options={[
              { value: 'low', label: 'Low' },
              { value: 'balanced', label: 'Balanced' },
              { value: 'high', label: 'High' },
            ]}
            onChange={(v) => update({ sensitivity: v })}
          />
        </div>
        <p className="muted">{SENSITIVITY_HELP[s.sensitivity]} Changes apply immediately, even while monitoring.</p>
      </section>

      <section className="group" aria-labelledby="g-shortcut">
        <div className="group-head">
          <div>
            <h2 id="g-shortcut">Keyboard shortcut</h2>
            <p className="muted">
              Press the shortcut on your meeting tab to start monitoring — no need to open the popup. Press it again to stop.
            </p>
          </div>
          <Switch label="Keyboard shortcut" checked={s.shortcutEnabled} onChange={(v) => update({ shortcutEnabled: v })} />
        </div>
        <div className="field shortcut-row">
          <kbd className={shortcut ? '' : 'missing'}>{shortcut === null ? '…' : shortcut || 'Not set'}</kbd>
          <button type="button" className="btn small" onClick={openShortcuts}>
            Change shortcut
          </button>
        </div>
        {shortcut === '' && (
          <p className="note">
            No key is assigned (another extension may be using Alt+Shift+P). Click “Change shortcut” to pick one.
          </p>
        )}
      </section>

      <section className="group" aria-labelledby="g-remind">
        <div className="group-head">
          <div>
            <h2 id="g-remind">Meeting reminder</h2>
            <p className="muted">
              When you join a call and PauseMate isn't monitoring yet, show a small reminder in the meeting page (once per
              meeting). Works on Google Meet, Zoom, Teams and any meeting site enabled below.
            </p>
          </div>
          <Switch
            label="Meeting reminder"
            checked={s.meetingReminderEnabled}
            onChange={(v) => update({ meetingReminderEnabled: v })}
          />
        </div>
      </section>

      <section className="group" aria-labelledby="g-sites">
        <h2 id="g-sites">More sites</h2>
        <p className="muted">
          Google Meet, Zoom, Teams, YouTube, YouTube Music and Spotify always work. Switch on any of these and Chrome will ask
          for access to that site only. Switching off removes the access.
        </p>
        {sites.error && <p className="note">{sites.error}</p>}
        <SiteList title="Meetings" kind="meeting" sites={sites} />
        <SiteList title="Music" kind="music" sites={sites} />
      </section>

      <section className="group" aria-labelledby="g-privacy">
        <h2 id="g-privacy">Privacy</h2>
        <ul className="list">
          <li>Meeting audio is analysed on your computer by a small speech-detection model (Silero VAD) bundled with the extension.</li>
          <li>Nothing is recorded, saved, transcribed or uploaded. No audio ever leaves Chrome.</li>
          <li>PauseMate never asks for access to your microphone — it listens only to the meeting tab's output.</li>
          <li>No analytics, no accounts, no remote code.</li>
        </ul>
      </section>

      <footer className="page-footer muted">
        PauseMate {chrome.runtime.getManifest().version} ·{' '}
        <a href={chrome.runtime.getURL('welcome.html')}>Open the welcome guide</a>
      </footer>
    </main>
  );
}

function SiteList({
  title,
  kind,
  sites,
}: {
  title: string;
  kind: ExtraSite['kind'];
  sites: ReturnType<typeof useExtraSites>;
}) {
  return (
    <div className="site-list">
      <h3>{title}</h3>
      {EXTRA_SITES.filter((x) => x.kind === kind).map((site) => (
        <div className="site-row" key={site.id}>
          <div>
            <div className="site-name">
              {site.name}
              {kind === 'meeting' && <span className="tag">beta</span>}
            </div>
            <div className="muted site-note">{site.note}</div>
          </div>
          <Switch
            label={`Enable ${site.name}`}
            checked={!!sites.enabled[site.id]}
            onChange={(v) => void sites.toggle(site, v)}
          />
        </div>
      ))}
    </div>
  );
}
