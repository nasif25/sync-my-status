import { describe, it, expect } from 'vitest';
import {
  addConnection,
  listConnections,
  removeConnection,
  selectTargets,
  updateConnection,
} from '@/lib/registry';
import type { SlackAuth } from '@/lib/types';

function slackAuth(teamId: string): SlackAuth {
  return { kind: 'slack-session', teamId, teamDomain: `${teamId}.slack.com` };
}

describe('connection registry', () => {
  it('adds, dedupes by key, and removes', async () => {
    const a = await addConnection({ provider: 'slack', label: 'Acme', auth: slackAuth('T1'), dedupeKey: 'slack:T1' });
    await addConnection({ provider: 'slack', label: 'Acme (again)', auth: slackAuth('T1'), dedupeKey: 'slack:T1' });
    let list = await listConnections();
    expect(list).toHaveLength(1);
    expect(list[0].label).toBe('Acme (again)');

    await addConnection({ provider: 'slack', label: 'Beta', auth: slackAuth('T2'), dedupeKey: 'slack:T2' });
    list = await listConnections();
    expect(list).toHaveLength(2);

    await removeConnection(a.id);
    list = await listConnections();
    expect(list).toHaveLength(1);
    expect(list[0].label).toBe('Beta');
  });
});

describe('selectTargets', () => {
  it('skips disabled, snoozed, and skipNext; consumes skipNext', async () => {
    const enabled = await addConnection({ provider: 'slack', label: 'On', auth: slackAuth('A'), dedupeKey: 'slack:A' });
    const disabled = await addConnection({ provider: 'slack', label: 'Off', auth: slackAuth('B'), dedupeKey: 'slack:B' });
    const snoozed = await addConnection({ provider: 'slack', label: 'Zz', auth: slackAuth('C'), dedupeKey: 'slack:C' });
    const skip = await addConnection({ provider: 'slack', label: 'Skip', auth: slackAuth('D'), dedupeKey: 'slack:D' });

    const now = 1_000_000;
    await updateConnection(disabled.id, { enabled: false });
    await updateConnection(snoozed.id, { snoozeUntil: now + 3600 });
    await updateConnection(skip.id, { skipNext: true });

    const { targets, skipped } = await selectTargets(now);
    expect(targets.map((t) => t.id)).toEqual([enabled.id]);
    const reasons = Object.fromEntries(skipped.map((s) => [s.connection.label, s.reason]));
    expect(reasons).toMatchObject({ Off: 'disabled', Zz: 'snoozed', Skip: 'skipped this update' });

    // skipNext should now be cleared on that connection
    const after = await listConnections();
    expect(after.find((c) => c.id === skip.id)?.skipNext).toBeUndefined();
  });

  it('auto-clears expired snooze and includes the connection', async () => {
    const c = await addConnection({ provider: 'slack', label: 'Wake', auth: slackAuth('E'), dedupeKey: 'slack:E' });
    const now = 2_000_000;
    await updateConnection(c.id, { snoozeUntil: now - 10 }); // already expired
    const { targets } = await selectTargets(now);
    expect(targets.map((t) => t.id)).toContain(c.id);
    const after = await listConnections();
    expect(after.find((x) => x.id === c.id)?.snoozeUntil).toBeUndefined();
  });
});
