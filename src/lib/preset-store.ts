/** CRUD for presets persisted in chrome.storage.local, merged with built-ins. */
import type { Preset } from './types';
import { getLocal, setLocal, getSyncedPresets, setSyncedPresets } from './storage';
import { mergePresets, isBuiltinId } from './presets';

function uuid(): string {
  return crypto.randomUUID();
}

/** Full list shown in the UI: refreshed built-ins + stored custom presets. */
export async function listPresets(): Promise<Preset[]> {
  const stored = await getLocal('presets');
  return mergePresets(stored);
}

/** Only the user-created presets (what we persist). */
export async function listCustomPresets(): Promise<Preset[]> {
  const stored = await getLocal('presets');
  return stored.filter((p) => !p.builtin && !isBuiltinId(p.id));
}

export async function addCustomPreset(input: Omit<Preset, 'id' | 'builtin'>): Promise<Preset> {
  const preset: Preset = { ...input, id: uuid(), builtin: false };
  const custom = await listCustomPresets();
  const next = [...custom, preset];
  await persist(next);
  return preset;
}

export async function updateCustomPreset(id: string, patch: Partial<Preset>): Promise<void> {
  if (isBuiltinId(id)) throw new Error('Built-in presets cannot be edited');
  const custom = await listCustomPresets();
  const next = custom.map((p) => (p.id === id ? { ...p, ...patch, id: p.id, builtin: false } : p));
  await persist(next);
}

export async function deleteCustomPreset(id: string): Promise<void> {
  if (isBuiltinId(id)) throw new Error('Built-in presets cannot be deleted');
  const custom = await listCustomPresets();
  await persist(custom.filter((p) => p.id !== id));
}

export async function reorderCustomPresets(orderedIds: string[]): Promise<void> {
  const custom = await listCustomPresets();
  const byId = new Map(custom.map((p) => [p.id, p]));
  const next = orderedIds.map((id) => byId.get(id)).filter((p): p is Preset => Boolean(p));
  await persist(next);
}

async function persist(custom: Preset[]): Promise<void> {
  await setLocal('presets', custom);
  const settings = await getLocal('settings');
  if (settings.syncPresets) await setSyncedPresets(custom);
}

/** On first run, hydrate custom presets from sync if local is empty. */
export async function hydrateFromSyncIfEmpty(): Promise<void> {
  const local = await getLocal('presets');
  if (local.length > 0) return;
  const synced = await getSyncedPresets();
  if (synced && synced.length) await setLocal('presets', synced);
}
