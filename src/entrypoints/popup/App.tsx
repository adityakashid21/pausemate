import { useState } from 'react';
import { activeMeeting, deriveGuard, isMonitoring } from '@/lib/controller/machine';
import { MIC_ON_WARNING, MIC_UNKNOWN_WARNING } from '@/lib/music/guard';
import { detectMeetingPlatform, detectMusicSite, isCapturableUrl, musicSiteDisplayName, platformDisplayName } from '@/lib/platforms';
import { AUTO_RESUME_DELAYS, DEFAULT_SETTINGS, type ControllerState, type MusicTabState } from '@/lib/types';
import { Dot, GearIcon, Logo, Row, Segmented, Switch, type Tone } from '@/ui/components';
import { extraSiteForUrl } from '@/lib/sites';
import { send, useActiveTab, useControllerState, useExtraSites, useSettings, useShortcut, useTabTitle } from '@/ui/hooks';

export function App() {
  const state = useControllerState();
  const [settingsRaw, updateSettings] = useSettings();
  const settings = settingsRaw ?? DEFAULT_SETTINGS;
  const activeTab = useActiveTab();
  const shortcut = useShortcut();
  const extraSites = useExtraSites();
  const meetingTitle = useTabTitle(state.meetingTabId);
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [confirmResume, setConfirmResume] = useState(false);

  const monitoring = isMonitoring(state);
  const guard = deriveGuard(state, settings);
  const meeting = activeMeeting(state);
  const musicTabs = Object.values(state.musicTabs).sort((a, b) => b.lastChangeAt - a.lastChangeAt);

  const activeUrl = activeTab?.url ?? '';
  const activePlatform = detectMeetingPlatform(activeUrl);
  const activeIsMusic = detectMusicSite(activeUrl) !== 'generic';
  const canCapture = !!activeTab?.id && isCapturableUrl(activeUrl) && !activeIsMusic;
  // An optional site (e.g. SoundCloud, Discord) the user hasn't switched on yet.
  const activeExtra = extraSiteForUrl(activeUrl);
  const extraNeedsEnable = !!activeExtra && extraSites.enabled[activeExtra.id] === false;
  const shortcutKey = settings.shortcutEnabled ? shortcut || '' : '';

  async function start() {
    if (!activeTab?.id) return;
    setBusy(true);
    setLocalError(null);
    try {
      const r = await send({ type: 'START_MONITORING', tabId: activeTab.id });
      if (r && r.ok === false && r.error) setLocalError(r.error);
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function resume(confirmedMic = false) {
    if (guard.micWarning !== 'none' && !confirmedMic) {
      setConfirmResume(true);
      return;
    }
    setConfirmResume(false);
    await send({ type: 'RESUME_MUSIC', confirmedMic });
  }

  const error = localError ?? state.error;

  return (
    <div className="popup">
      <header className="header">
        <Logo />
        <div className="titles">
          <h1>PauseMate</h1>
          <p>Smart Meeting Music Control</p>
        </div>
        <button className="icon-btn" title="Settings" aria-label="Open settings" onClick={() => chrome.runtime.openOptionsPage()}>
          <GearIcon />
        </button>
      </header>

      {state.notice && (
        <div className="banner fade-in" role="alert">
          {state.notice.message}
          <div className="actions">
            {state.notice.tabIds[0] !== undefined && (
              <button className="btn small" onClick={() => send({ type: 'FOCUS_TAB', tabId: state.notice!.tabIds[0]! })}>
                Open music tab
              </button>
            )}
            <button className="btn small" onClick={() => send({ type: 'DISMISS_NOTICE' })}>
              Dismiss
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="banner danger fade-in" role="alert">
          {error}
        </div>
      )}

      {/* ── Monitoring ─────────────────────────────────────── */}
      <section className="section" aria-labelledby="sec-mon">
        <h2 className="section-label" id="sec-mon">
          Monitoring
        </h2>
        <Row label="Status">
          <Dot tone={monitoringTone(state)} pulse={state.monitoring === 'starting'} />
          {monitoringLabel(state)}
        </Row>
        <Row label="Platform">
          {monitoring ? platformDisplayName(state.meetingPlatform) : activePlatform !== 'unknown' ? platformDisplayName(activePlatform) : '—'}
        </Row>
        {monitoring && meetingTitle && (
          <Row label="Meeting tab">
            <button className="btn link truncate" title={meetingTitle} onClick={() => send({ type: 'FOCUS_TAB', tabId: state.meetingTabId! })}>
              {meetingTitle}
            </button>
          </Row>
        )}
        <div className="controls">
          {monitoring ? (
            <button className="btn block danger-outline" onClick={() => send({ type: 'STOP_MONITORING' })}>
              Stop Monitoring
            </button>
          ) : (
            <button className="btn primary block" disabled={!canCapture || busy} onClick={start}>
              {busy ? 'Starting…' : 'Start Monitoring'}
            </button>
          )}
        </div>
        {!monitoring && <p className="hint">{startHint(activeUrl, activePlatform, activeIsMusic, canCapture, shortcutKey)}</p>}
        {extraNeedsEnable && activeExtra && (
          <p className="hint">
            PauseMate isn't switched on for {activeExtra.name} yet.{' '}
            <button className="btn link" onClick={() => void extraSites.toggle(activeExtra, true)}>
              Enable {activeExtra.name}
            </button>
          </p>
        )}
      </section>

      {/* ── Audio ──────────────────────────────────────────── */}
      <section className="section" aria-labelledby="sec-audio">
        <h2 className="section-label" id="sec-audio">
          Audio
        </h2>
        <Row label="Speech">
          {state.monitoring === 'active' ? (
            state.speech === 'speaking' ? (
              <>
                <Dot tone="warn" pulse /> Speaking
              </>
            ) : (
              <>
                <Dot tone="idle" /> Silent
              </>
            )
          ) : (
            <span className="muted">Not listening</span>
          )}
        </Row>
        <Row label="Music">{musicSummary(musicTabs, state)}</Row>
        {musicTabs.length > 0 && (
          <ul className="tabs" aria-label="Music tabs">
            {musicTabs.map((t) => (
              <li key={t.tabId}>
                <button className="tab" onClick={() => send({ type: 'FOCUS_TAB', tabId: t.tabId })} title="Switch to this tab">
                  <Dot tone={t.playing ? 'ok' : t.pausedBy === 'extension' ? 'accent' : 'idle'} />
                  <span className="tab-site">{musicSiteDisplayName(t.site)}</span>
                  <span className="tab-title">{t.controllable ? t.title : 'No playable media found'}</span>
                  <span className="tab-state">{tabStateLabel(t)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {activeTab?.id !== undefined &&
          !activeIsMusic &&
          activePlatform === 'unknown' &&
          isCapturableUrl(activeUrl) &&
          !state.musicTabs[String(activeTab.id)] &&
          state.meetingTabId !== activeTab.id && (
            <p className="hint">
              Music on this site?{' '}
              <button
                className="btn link"
                onClick={async () => {
                  const r = await send({ type: 'CONTROL_TAB', tabId: activeTab.id! });
                  if (r && r.ok === false && r.error) setLocalError(r.error);
                }}
              >
                Let PauseMate control this tab
              </button>
            </p>
          )}
        <div className="controls two">
          <button className="btn" disabled={musicTabs.length === 0} onClick={() => send({ type: 'PAUSE_MUSIC' })}>
            Pause Music
          </button>
          <button className="btn" disabled={musicTabs.length === 0} onClick={() => resume(false)}>
            Resume Music
          </button>
        </div>
        {confirmResume && (
          <div className="confirm fade-in" role="alertdialog" aria-label="Microphone warning">
            <p>{guard.micWarning === 'on' ? MIC_ON_WARNING : MIC_UNKNOWN_WARNING}</p>
            <div className="controls two">
              <button className="btn" onClick={() => setConfirmResume(false)}>
                Cancel
              </button>
              <button className="btn primary" onClick={() => resume(true)}>
                Play Anyway
              </button>
            </div>
          </div>
        )}
      </section>

      {/* ── Microphone ─────────────────────────────────────── */}
      <section className="section" aria-labelledby="sec-mic">
        <h2 className="section-label" id="sec-mic">
          Microphone
        </h2>
        {meeting ? (
          <>
            <div className={`mic-pill mic-${meeting.mic}`} role="status">
              <span className="dot" aria-hidden="true" />
              {meeting.mic === 'on' ? 'MIC ON' : meeting.mic === 'off' ? 'MIC OFF' : 'MIC STATUS UNKNOWN'}
              <span className="mic-platform">{platformDisplayName(meeting.platform)}</span>
            </div>
            <p className="hint">{meeting.micDetail}</p>
          </>
        ) : (
          <p className="muted small">No active meeting detected.</p>
        )}
      </section>

      {/* ── Settings ───────────────────────────────────────── */}
      <section className="section" aria-labelledby="sec-set">
        <h2 className="section-label" id="sec-set">
          Settings
        </h2>
        <div className="setting">
          <span className="label">Automatic resume</span>
          <Segmented
            label="Automatic resume after silence"
            value={settings.autoResumeEnabled ? settings.autoResumeDelaySec : 0}
            options={[{ value: 0, label: 'Off' }, ...AUTO_RESUME_DELAYS.map((d) => ({ value: d, label: `${d}s` }))]}
            onChange={(v) =>
              v === 0
                ? updateSettings({ autoResumeEnabled: false })
                : updateSettings({ autoResumeEnabled: true, autoResumeDelaySec: v as (typeof AUTO_RESUME_DELAYS)[number] })
            }
          />
          <p className="hint">
            {settings.autoResumeEnabled
              ? `Music resumes after ${settings.autoResumeDelaySec}s of silence — only if PauseMate paused it.`
              : 'Music stays paused after speech until you press Play.'}
          </p>
        </div>
        <div className="row">
          <span className="label">Microphone warning</span>
          <Switch
            label="Microphone warning"
            checked={settings.micWarningEnabled}
            onChange={(v) => updateSettings({ micWarningEnabled: v })}
          />
        </div>
      </section>
    </div>
  );
}

function monitoringTone(s: ControllerState): Tone {
  switch (s.monitoring) {
    case 'active':
      return 'ok';
    case 'starting':
      return 'accent';
    case 'error':
      return 'danger';
    default:
      return 'idle';
  }
}

function monitoringLabel(s: ControllerState) {
  switch (s.monitoring) {
    case 'active':
      return 'Active';
    case 'starting':
      return 'Starting…';
    case 'error':
      return 'Stopped (error)';
    default:
      return 'Inactive';
  }
}

function startHint(
  url: string,
  platform: ReturnType<typeof detectMeetingPlatform>,
  isMusic: boolean,
  canCapture: boolean,
  shortcut: string,
) {
  const orKey = shortcut ? ` (or press ${shortcut} there)` : '';
  if (isMusic) return `Switch to your meeting tab, open PauseMate there, then press Start Monitoring${orKey}.`;
  if (!canCapture) return `Open your meeting (Google Meet, Zoom or Teams in the browser), then press Start Monitoring there${orKey}.`;
  if (platform === 'unknown')
    return `Unrecognised meeting site (${hostOf(url)}). Speech detection works; microphone status will show UNKNOWN.`;
  return `Ready to listen to this ${platformDisplayName(platform)} tab${shortcut ? ` — tip: ${shortcut} starts it without opening this popup` : ''}. Audio is analysed locally and never recorded.`;
}

function hostOf(url: string) {
  try {
    return new URL(url).hostname;
  } catch {
    return 'this page';
  }
}

function tabStateLabel(t: MusicTabState) {
  if (t.playing) return 'Playing';
  switch (t.pausedBy) {
    case 'extension':
      return 'Paused by PauseMate';
    case 'guard':
      return 'Held (mic)';
    case 'ended':
      return 'Ended';
    default:
      return 'Paused';
  }
}

function musicSummary(tabs: MusicTabState[], s: ControllerState) {
  if (!tabs.length) return <span className="muted">No music tabs</span>;
  if (tabs.some((t) => t.playing))
    return (
      <>
        <Dot tone="ok" /> Playing
      </>
    );
  if (tabs.some((t) => t.pausedBy === 'extension'))
    return (
      <>
        <Dot tone="accent" /> {s.resumeTimer ? 'Paused · resuming soon' : 'Paused by PauseMate'}
      </>
    );
  return (
    <>
      <Dot tone="idle" /> Paused
    </>
  );
}
