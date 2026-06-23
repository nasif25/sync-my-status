/** Built-in presets and the pure preset → UnifiedStatus resolver. */
import type { Preset, UnifiedStatus } from './types';

/** The readymade list shipped with the extension. Order = display order. */
export const BUILTIN_PRESETS: Preset[] = [
  { id: 'online', builtin: true, label: 'Online', presence: 'online' },
  { id: 'away', builtin: true, label: 'Away', presence: 'away', text: 'Away', emoji: ':large_yellow_circle:' },
  { id: 'busy', builtin: true, label: 'Busy', presence: 'dnd', text: 'Busy', emoji: ':no_entry:' },
  { id: 'meeting', builtin: true, label: 'In a Meeting', presence: 'dnd', text: 'In a meeting', emoji: ':calendar:' },
  { id: 'commuting', builtin: true, label: 'Commuting', presence: 'away', text: 'Commuting', emoji: ':car:' },
  { id: 'focus', builtin: true, label: 'Focus', presence: 'dnd', text: 'Focusing', emoji: ':dart:' },
  { id: 'vacation', builtin: true, label: 'Vacation', presence: 'away', text: 'On vacation', emoji: ':palm_tree:' },
  { id: 'sick', builtin: true, label: 'Sick', presence: 'away', text: 'Out sick', emoji: ':face_with_thermometer:' },
];

const BUILTIN_IDS = new Set(BUILTIN_PRESETS.map((p) => p.id));

export function isBuiltinId(id: string): boolean {
  return BUILTIN_IDS.has(id);
}

/**
 * Merge the canonical built-ins with the user's stored presets.
 * Built-ins are always refreshed from code (so default improvements ship);
 * user (custom) presets are preserved untouched and appended after.
 */
export function mergePresets(stored: Preset[]): Preset[] {
  const custom = stored.filter((p) => !p.builtin && !isBuiltinId(p.id));
  return [...BUILTIN_PRESETS.map((p) => ({ ...p })), ...custom];
}

/**
 * Resolve a preset into a concrete UnifiedStatus.
 * @param now unix seconds (injected for testability)
 * @param overrideDurationMins optional explicit duration chosen in the UI (e.g. Vacation end)
 */
export function resolvePreset(
  preset: Preset,
  now: number,
  overrideDurationMins?: number,
): UnifiedStatus {
  const status: UnifiedStatus = {
    presence: preset.presence,
    text: preset.text,
    emoji: preset.emoji,
  };
  const mins = overrideDurationMins ?? preset.defaultDurationMins;
  if (mins && mins > 0) {
    status.expiresAt = now + mins * 60;
  }
  return status;
}

/** Build a UnifiedStatus for an explicit end timestamp (e.g. a date picker). */
export function resolvePresetWithEnd(preset: Preset, endUnix?: number): UnifiedStatus {
  const status: UnifiedStatus = {
    presence: preset.presence,
    text: preset.text,
    emoji: preset.emoji,
  };
  if (endUnix && endUnix > 0) status.expiresAt = endUnix;
  return status;
}

export const OFFLINE_STATUS: UnifiedStatus = { presence: 'away', text: '' };
