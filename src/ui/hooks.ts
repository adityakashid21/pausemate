import { useCallback, useEffect, useState } from 'react';
import { INITIAL_STATE, type ControllerState, type Settings } from '@/lib/types';
import { loadSettings, onSettingsChanged, saveSettings } from '@/lib/settings';
import type { PopupToBackground } from '@/lib/messages';
import { TOGGLE_COMMAND } from '@/lib/commands';
import { EXTRA_SITES, type ExtraSite } from '@/lib/sites';

/** Live controller state. The service worker persists it in storage.session; we subscribe. */
export function useControllerState(): ControllerState {
  const [state, setState] = useState<ControllerState>(INITIAL_STATE);
  useEffect(() => {
    let alive = true;
    chrome.storage.session.get('controller').then((d) => {
      if (alive && d.controller) setState({ ...INITIAL_STATE, ...(d.controller as ControllerState) });
    });
    const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'session' && changes.controller) {
        setState({ ...INITIAL_STATE, ...((changes.controller.newValue as ControllerState) ?? {}) });
      }
    };
    chrome.storage.onChanged.addListener(listener);
    return () => {
      alive = false;
      chrome.storage.onChanged.removeListener(listener);
    };
  }, []);
  return state;
}

export function useSettings(): [Settings | null, (patch: Partial<Settings>) => void] {
  const [settings, setSettings] = useState<Settings | null>(null);
  useEffect(() => {
    void loadSettings().then(setSettings);
    return onSettingsChanged((next) => setSettings(next));
  }, []);
  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((s) => (s ? { ...s, ...patch } : s)); // optimistic
    void saveSettings(patch);
  }, []);
  return [settings, update];
}

export function useActiveTab(): chrome.tabs.Tab | null {
  const [tab, setTab] = useState<chrome.tabs.Tab | null>(null);
  useEffect(() => {
    void chrome.tabs.query({ active: true, currentWindow: true }).then(([t]) => setTab(t ?? null));
  }, []);
  return tab;
}

export function useTabTitle(tabId: number | null): string | null {
  const [title, setTitle] = useState<string | null>(null);
  useEffect(() => {
    if (tabId === null) return setTitle(null);
    chrome.tabs.get(tabId).then(
      (t) => setTitle(t.title ?? null),
      () => setTitle(null),
    );
  }, [tabId]);
  return title;
}

/** The keyboard shortcut currently assigned to "toggle monitoring" ('' if none/conflict). */
export function useShortcut(): string | null {
  const [key, setKey] = useState<string | null>(null);
  useEffect(() => {
    void chrome.commands.getAll().then((cmds) => setKey(cmds.find((c) => c.name === TOGGLE_COMMAND)?.shortcut ?? ''));
  }, []);
  return key;
}

/** Which optional sites are enabled (= their permission is granted), with on/off actions. */
export function useExtraSites() {
  const [enabled, setEnabled] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const next: Record<string, boolean> = {};
    for (const s of EXTRA_SITES) next[s.id] = await chrome.permissions.contains({ origins: s.origins });
    setEnabled(next);
  }, []);

  useEffect(() => {
    void refresh();
    const onChange = () => void refresh();
    chrome.permissions.onAdded.addListener(onChange);
    chrome.permissions.onRemoved.addListener(onChange);
    return () => {
      chrome.permissions.onAdded.removeListener(onChange);
      chrome.permissions.onRemoved.removeListener(onChange);
    };
  }, [refresh]);

  /** Must be called from a click handler: Chrome shows its permission prompt. */
  const toggle = useCallback(
    async (site: ExtraSite, on: boolean) => {
      setError(null);
      try {
        if (on) {
          const granted = await chrome.permissions.request({ origins: site.origins });
          if (!granted) setError(`${site.name} was not enabled (permission declined).`);
        } else {
          await chrome.permissions.remove({ origins: site.origins });
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
      await refresh();
    },
    [refresh],
  );

  return { enabled, toggle, error };
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

export function send<T = { ok?: boolean; error?: string | null }>(
  msg: DistributiveOmit<PopupToBackground, 'target'>,
): Promise<T> {
  return chrome.runtime.sendMessage({ target: 'background', ...msg }) as Promise<T>;
}
