/** Thin promise wrappers over chrome.storage with typed keys. */
import type { Connection, Preset, Settings, UnifiedStatus } from './types';
import { DEFAULT_SETTINGS } from './types';

interface LocalSchema {
  connections: Connection[];
  presets: Preset[];
  lastStatus: UnifiedStatus | null;
  settings: Settings;
}

const DEFAULTS: LocalSchema = {
  connections: [],
  presets: [],
  lastStatus: null,
  settings: DEFAULT_SETTINGS,
};

export async function getLocal<K extends keyof LocalSchema>(key: K): Promise<LocalSchema[K]> {
  const res = await chrome.storage.local.get(key);
  return (res[key] ?? DEFAULTS[key]) as LocalSchema[K];
}

export async function setLocal<K extends keyof LocalSchema>(
  key: K,
  value: LocalSchema[K],
): Promise<void> {
  await chrome.storage.local.set({ [key]: value });
}

export async function updateLocal<K extends keyof LocalSchema>(
  key: K,
  updater: (current: LocalSchema[K]) => LocalSchema[K],
): Promise<LocalSchema[K]> {
  const current = await getLocal(key);
  const next = updater(current);
  await setLocal(key, next);
  return next;
}

/** Subscribe to changes for a given local key. Returns an unsubscribe fn. */
export function onLocalChange<K extends keyof LocalSchema>(
  key: K,
  cb: (value: LocalSchema[K]) => void,
): () => void {
  const listener = (
    changes: { [k: string]: chrome.storage.StorageChange },
    area: string,
  ) => {
    if (area === 'local' && key in changes) {
      cb((changes[key].newValue ?? DEFAULTS[key]) as LocalSchema[K]);
    }
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}

// --- sync mirror (custom presets only; never tokens) ---

export async function getSyncedPresets(): Promise<Preset[] | null> {
  try {
    const res = await chrome.storage.sync.get('presets');
    return (res.presets as Preset[]) ?? null;
  } catch {
    return null;
  }
}

export async function setSyncedPresets(presets: Preset[]): Promise<void> {
  try {
    await chrome.storage.sync.set({ presets: presets.filter((p) => !p.builtin) });
  } catch {
    /* sync may be disabled/over quota — non-fatal */
  }
}
