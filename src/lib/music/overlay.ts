/**
 * In-page warning UI for music tabs. Rendered inside a CLOSED shadow root so
 * the host page cannot restyle it or script its buttons.
 */
import { MIC_ON_WARNING, MIC_UNKNOWN_WARNING, SPEECH_HOLD_MESSAGE } from './guard';

export type OverlayKind = 'mic-on' | 'mic-unknown' | 'speech' | 'info';

const STYLE = `
:host { all: initial; }
.wrap { position: fixed; top: 16px; left: 50%; transform: translateX(-50%); z-index: 2147483647;
  font: 14px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: var(--fg);
  --bg: #ffffff; --fg: #17191c; --muted: #5d6470; --border: #e3e5e8; --accent: #0f766e; --warn: #b45309;
  animation: in .18s ease-out; }
@media (prefers-color-scheme: dark) {
  .wrap { --bg: #1b1d21; --fg: #eceef1; --muted: #a2a9b4; --border: #2d3036; --accent: #2dd4bf; --warn: #f59e0b; }
}
@keyframes in { from { opacity: 0; transform: translate(-50%, -6px); } to { opacity: 1; transform: translate(-50%, 0); } }
.card { width: min(420px, calc(100vw - 32px)); box-sizing: border-box; background: var(--bg);
  border: 1px solid var(--border); border-radius: 12px; padding: 16px 16px 14px;
  box-shadow: 0 12px 32px rgba(0,0,0,.18), 0 2px 6px rgba(0,0,0,.08); }
.head { display: flex; align-items: center; gap: 8px; font-weight: 600; font-size: 13px; letter-spacing: .01em; }
.dot { width: 8px; height: 8px; border-radius: 50%; background: var(--warn); box-shadow: 0 0 0 3px color-mix(in srgb, var(--warn) 20%, transparent); }
.brand { color: var(--muted); font-weight: 500; margin-left: auto; font-size: 12px; }
p { margin: 8px 0 14px; color: var(--fg); }
.row { display: flex; gap: 8px; justify-content: flex-end; }
button { font: inherit; font-size: 13px; font-weight: 500; border-radius: 8px; padding: 7px 14px; cursor: pointer;
  border: 1px solid var(--border); background: transparent; color: var(--fg); }
button:hover { background: color-mix(in srgb, var(--fg) 6%, transparent); }
button.primary { background: var(--fg); color: var(--bg); border-color: var(--fg); }
button.primary:hover { opacity: .9; }
button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
`;

let host: HTMLElement | null = null;
let root: ShadowRoot | null = null;
let dismissTimer: ReturnType<typeof setTimeout> | null = null;

function ensureRoot(): ShadowRoot {
  if (host && root && host.isConnected) return root;
  host = document.createElement('pausemate-overlay');
  root = host.attachShadow({ mode: 'closed' });
  (document.body ?? document.documentElement).appendChild(host);
  return root;
}

export function hideOverlay() {
  if (dismissTimer) clearTimeout(dismissTimer);
  dismissTimer = null;
  host?.remove();
  host = root = null;
}

export interface OverlayOptions {
  kind: OverlayKind;
  platformName?: string;
  text?: string;
  /** Overrides the default heading for this kind. */
  title?: string;
  /** Auto-dismiss time for 'info' (default 6 s). */
  durationMs?: number;
  onPlayAnyway?: () => void;
  onCancel?: () => void;
}

export function showOverlay(opts: OverlayOptions) {
  hideOverlay();
  const r = ensureRoot();
  const titles: Record<OverlayKind, string> = {
    'mic-on': 'Meeting microphone is ON',
    'mic-unknown': 'Microphone status unknown',
    speech: 'Music held — someone is speaking',
    info: 'PauseMate',
  };
  const body =
    opts.text ??
    (opts.kind === 'mic-on' ? MIC_ON_WARNING : opts.kind === 'mic-unknown' ? MIC_UNKNOWN_WARNING : SPEECH_HOLD_MESSAGE);

  r.innerHTML = '';
  const style = document.createElement('style');
  style.textContent = STYLE;
  const wrap = document.createElement('div');
  wrap.className = 'wrap';
  wrap.setAttribute('role', opts.kind === 'info' ? 'status' : 'alertdialog');
  wrap.setAttribute('aria-live', 'assertive');
  const heading = opts.title ?? titles[opts.kind];
  wrap.setAttribute('aria-label', heading);

  const card = document.createElement('div');
  card.className = 'card';
  const head = document.createElement('div');
  head.className = 'head';
  const dot = document.createElement('span');
  dot.className = 'dot';
  const title = document.createElement('span');
  title.textContent = heading;
  const brand = document.createElement('span');
  brand.className = 'brand';
  brand.textContent = opts.platformName ? `PauseMate · ${opts.platformName}` : 'PauseMate';
  head.append(dot, title, brand);
  const p = document.createElement('p');
  p.textContent = body;
  card.append(head, p);

  const row = document.createElement('div');
  row.className = 'row';
  if (opts.kind === 'info') {
    const ok = button('OK', true, hideOverlay);
    row.append(ok);
    dismissTimer = setTimeout(hideOverlay, opts.durationMs ?? 6000);
  } else {
    const cancel = button(opts.kind === 'speech' ? 'Keep paused' : 'Cancel', false, () => {
      hideOverlay();
      opts.onCancel?.();
    });
    const play = button('Play Anyway', true, () => {
      hideOverlay();
      opts.onPlayAnyway?.();
    });
    row.append(cancel, play);
    if (opts.kind === 'speech') dismissTimer = setTimeout(hideOverlay, 8000);
  }
  card.append(row);
  wrap.append(card);
  r.append(style, wrap);
  // Keyboard users: focus the safe choice.
  (row.firstElementChild as HTMLButtonElement | null)?.focus({ preventScroll: true });
}

function button(label: string, primary: boolean, onClick: () => void) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  if (primary) b.className = 'primary';
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    onClick();
  });
  return b;
}
