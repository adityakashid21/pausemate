import { Logo } from '@/ui/components';
import { useShortcut } from '@/ui/hooks';

export function App() {
  const shortcut = useShortcut();

  return (
    <main className="welcome">
      <header className="hero">
        <Logo size={44} />
        <h1>Welcome to PauseMate</h1>
        <p className="muted">Your music pauses the moment someone speaks in your meeting. Three steps, once per meeting.</p>
      </header>

      <ol className="steps">
        <li>
          <span className="num" aria-hidden="true">
            1
          </span>
          <div>
            <h2>Play your music</h2>
            <p className="muted">YouTube, YouTube Music or Spotify in any tab — just like you normally would.</p>
          </div>
        </li>
        <li>
          <span className="num" aria-hidden="true">
            2
          </span>
          <div>
            <h2>Start monitoring on your meeting tab</h2>
            {shortcut ? (
              <p className="muted">
                Go to your Google Meet, Zoom or Teams tab and press <kbd>{shortcut}</kbd> — or click the PauseMate icon and
                choose <strong>Start Monitoring</strong>. You'll keep hearing the meeting normally.
              </p>
            ) : (
              <p className="muted">
                Go to your Google Meet, Zoom or Teams tab, click the PauseMate icon and choose <strong>Start Monitoring</strong>
                . You'll keep hearing the meeting normally.{' '}
                {shortcut === '' && (
                  <>
                    Prefer a keyboard shortcut? Your browser didn't assign one (another extension may use Alt+Shift+P) —{' '}
                    <button
                      type="button"
                      className="btn link"
                      onClick={() => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' })}
                    >
                      set one here
                    </button>
                    .
                  </>
                )}
              </p>
            )}
          </div>
        </li>
        <li>
          <span className="num" aria-hidden="true">
            3
          </span>
          <div>
            <h2>Someone speaks → music pauses</h2>
            <p className="muted">
              It stays paused until you press Play. Want it to come back on its own after a few seconds of silence? Turn on
              Automatic resume in settings.
            </p>
          </div>
        </li>
      </ol>

      <section className="tips">
        <p>
          <strong>Tip:</strong> pin PauseMate — click the puzzle-piece icon in the toolbar, then the pin next to PauseMate.
        </p>
        <p>
          <strong>Safety:</strong> if your meeting microphone is ON, PauseMate asks before any music plays, so the meeting
          doesn't hear it.
        </p>
        <p className="muted">
          Speech detection runs on your computer. Nothing is recorded, transcribed or uploaded.
        </p>
      </section>

      <div className="actions">
        <button type="button" className="btn primary" onClick={() => chrome.runtime.openOptionsPage()}>
          Open settings
        </button>
        <button type="button" className="btn" onClick={() => window.close()}>
          Got it
        </button>
      </div>
    </main>
  );
}
