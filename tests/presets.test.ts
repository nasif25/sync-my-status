import { describe, it, expect } from 'vitest';
import { BUILTIN_PRESETS, mergePresets, resolvePreset, resolvePresetWithEnd, isBuiltinId } from '@/lib/presets';
import type { Preset } from '@/lib/types';

const customPreset: Preset = { id: 'abc', builtin: false, label: 'School run', presence: 'away', text: 'Back soon' };

describe('mergePresets', () => {
  it('always includes all built-ins first, then custom', () => {
    const merged = mergePresets([customPreset]);
    expect(merged.slice(0, BUILTIN_PRESETS.length).map((p) => p.id)).toEqual(BUILTIN_PRESETS.map((p) => p.id));
    expect(merged[merged.length - 1].id).toBe('abc');
  });

  it('refreshes built-ins from code and ignores stale built-in copies in storage', () => {
    const staleBuiltin: Preset = { id: 'away', builtin: true, label: 'OLD', presence: 'online' };
    const merged = mergePresets([staleBuiltin, customPreset]);
    const away = merged.find((p) => p.id === 'away')!;
    expect(away.label).toBe('Away'); // from code, not "OLD"
    expect(merged.filter((p) => p.id === 'away')).toHaveLength(1);
  });
});

describe('resolvePreset', () => {
  it('carries presence/text/emoji and no expiry by default', () => {
    const s = resolvePreset(BUILTIN_PRESETS.find((p) => p.id === 'vacation')!, 1000);
    expect(s.presence).toBe('away');
    expect(s.text).toBe('On vacation');
    expect(s.expiresAt).toBeUndefined();
  });

  it('applies an override duration to expiresAt', () => {
    const s = resolvePreset(BUILTIN_PRESETS.find((p) => p.id === 'sick')!, 1000, 120);
    expect(s.expiresAt).toBe(1000 + 120 * 60);
  });
});

describe('resolvePresetWithEnd', () => {
  it('sets explicit end unix when provided', () => {
    const s = resolvePresetWithEnd(BUILTIN_PRESETS[0], 5555);
    expect(s.expiresAt).toBe(5555);
  });
  it('omits expiry when end is falsy', () => {
    expect(resolvePresetWithEnd(BUILTIN_PRESETS[0]).expiresAt).toBeUndefined();
  });
});

describe('isBuiltinId', () => {
  it('recognizes built-in ids', () => {
    expect(isBuiltinId('vacation')).toBe(true);
    expect(isBuiltinId('abc')).toBe(false);
  });
});
