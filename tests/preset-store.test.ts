import { describe, it, expect } from 'vitest';
import {
  addCustomPreset,
  deleteCustomPreset,
  listCustomPresets,
  listPresets,
  updateCustomPreset,
} from '@/lib/preset-store';
import { BUILTIN_PRESETS } from '@/lib/presets';

describe('preset store', () => {
  it('persists custom presets alongside built-ins', async () => {
    await addCustomPreset({ label: 'Gym', presence: 'away', text: 'At the gym' });
    const all = await listPresets();
    expect(all).toHaveLength(BUILTIN_PRESETS.length + 1);
    expect(all[all.length - 1].label).toBe('Gym');

    const custom = await listCustomPresets();
    expect(custom).toHaveLength(1);
    expect(custom[0].builtin).toBe(false);
  });

  it('edits and deletes only custom presets', async () => {
    const p = await addCustomPreset({ label: 'Gym', presence: 'away' });
    await updateCustomPreset(p.id, { label: 'Workout' });
    expect((await listCustomPresets())[0].label).toBe('Workout');

    await deleteCustomPreset(p.id);
    expect(await listCustomPresets()).toHaveLength(0);
  });

  it('refuses to edit or delete built-ins', async () => {
    await expect(updateCustomPreset('vacation', { label: 'x' })).rejects.toThrow();
    await expect(deleteCustomPreset('away')).rejects.toThrow();
  });
});
