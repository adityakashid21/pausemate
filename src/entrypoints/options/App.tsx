import { AUTO_RESUME_DELAYS, DEFAULT_SETTINGS, type Sensitivity } from '@/lib/types';
import { Logo, Segmented, Switch } from '@/ui/components';
import { useSettings } from '@/ui/hooks';

const SENSITIVITY_HELP: Record<Sensitivity, string> = {
  low: 'Fewest false pauses. Very quiet or distant speakers may be missed.',
  balanced: 'Recommended. Reacts to normal speech, ignores most background noise.',
  high: 'Reacts to quiet speech too. Expect occasional pauses from noise.',
};

export function App() {
  const [raw, update] = useSettings();
  const s = raw ?? DEFAULT_SETTINGS;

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

      <section className="group" aria-labelledby="g-privacy">
        <h2 id="g-privacy">Privacy</h2>
        <ul className="list">
          <li>Meeting audio is analysed on your computer by a small speech-detection model (Silero VAD) bundled with the extension.</li>
          <li>Nothing is recorded, saved, transcribed or uploaded. No audio ever leaves Chrome.</li>
          <li>PauseMate never asks for access to your microphone — it listens only to the meeting tab's output.</li>
          <li>No analytics, no accounts, no remote code.</li>
        </ul>
      </section>

      <footer className="page-footer muted">PauseMate {chrome.runtime.getManifest().version}</footer>
    </main>
  );
}
