import { useCallback, useEffect, useState } from 'react';
import { INITIAL_STATE, type ControllerState, type Settings } from '@/lib/types';
import { loadSettings, onSettingsChanged, saveSettings } from '@/lib/settings';
import type { PopupToBackground } from '@/lib/messages';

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

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

export function send<T = { ok?: boolean; error?: string | null }>(
  msg: DistributiveOmit<PopupToBackground, 'target'>,
): Promise<T> {
  return chrome.runtime.sendMessage({ target: 'background', ...msg }) as Promise<T>;
}
