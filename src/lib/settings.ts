import { AUTO_RESUME_DELAYS, DEFAULT_SETTINGS, type Settings } from './types';

const KEY = 'settings';

/** Validate untrusted/partial stored data and fill defaults. Pure. */
export function normalizeSettings(raw: unknown): Settings {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<Record<keyof Settings, unknown>>;
  const delay = AUTO_RESUME_DELAYS.find((d) => d === r.autoResumeDelaySec) ?? DEFAULT_SETTINGS.autoResumeDelaySec;
  const sensitivity =
    r.sensitivity === 'low' || r.sensitivity === 'balanced' || r.sensitivity === 'high'
      ? r.sensitivity
      : DEFAULT_SETTINGS.sensitivity;
  const bool = (k: 'autoResumeEnabled' | 'micWarningEnabled' | 'shortcutEnabled' | 'meetingReminderEnabled') =>
    typeof r[k] === 'boolean' ? (r[k] as boolean) : DEFAULT_SETTINGS[k];
  return {
    autoResumeEnabled: bool('autoResumeEnabled'),
    autoResumeDelaySec: delay,
    micWarningEnabled: bool('micWarningEnabled'),
    sensitivity,
    shortcutEnabled: bool('shortcutEnabled'),
    meetingReminderEnabled: bool('meetingReminderEnabled'),
  };
}

export async function loadSettings(): Promise<Settings> {
  const data = await chrome.storage.sync.get(KEY);
  return normalizeSettings(data[KEY]);
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = normalizeSettings({ ...(await loadSettings()), ...patch });
  await chrome.storage.sync.set({ [KEY]: next });
  return next;
}

export function onSettingsChanged(cb: (next: Settings, prev: Settings) => void): () => void {
  const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area !== 'sync' || !changes[KEY]) return;
    cb(normalizeSettings(changes[KEY].newValue), normalizeSettings(changes[KEY].oldValue));
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}

export const SETTINGS_KEY = KEY;
