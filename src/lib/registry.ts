/** CRUD + selection logic for the connection registry. */
import type { Connection, ConnectionAuth, ProviderId } from './types';
import { getLocal, setLocal, updateLocal } from './storage';

export async function listConnections(): Promise<Connection[]> {
  return getLocal('connections');
}

export async function getConnection(id: string): Promise<Connection | undefined> {
  return (await listConnections()).find((c) => c.id === id);
}

export async function addConnection(input: {
  provider: ProviderId;
  label: string;
  auth: ConnectionAuth;
  /** Stable de-dupe key so re-connecting the same workspace updates instead of duplicating. */
  dedupeKey?: string;
}): Promise<Connection> {
  const conn: Connection = {
    id: crypto.randomUUID(),
    provider: input.provider,
    label: input.label,
    enabled: true,
    auth: input.auth,
  };
  await updateLocal('connections', (list) => {
    if (input.dedupeKey) {
      const existing = list.find((c) => connectionKey(c) === input.dedupeKey);
      if (existing) {
        return list.map((c) =>
          c.id === existing.id ? { ...c, label: input.label, auth: input.auth, enabled: true } : c,
        );
      }
    }
    return [...list, conn];
  });
  return (await getConnection(conn.id)) ?? conn;
}

export async function updateConnection(id: string, patch: Partial<Connection>): Promise<void> {
  await updateLocal('connections', (list) =>
    list.map((c) => (c.id === id ? { ...c, ...patch, id: c.id } : c)),
  );
}

export async function removeConnection(id: string): Promise<void> {
  await updateLocal('connections', (list) => list.filter((c) => c.id !== id));
}

/** Stable identity for a connection (provider + workspace), used for de-dup. */
export function connectionKey(c: Connection): string {
  switch (c.auth.kind) {
    case 'slack-session':
      return `slack:${c.auth.teamId}`;
    case 'teams-session':
      return `teams:${c.auth.account || c.id}`;
    case 'gchat-session':
      return `gchat:${c.auth.accountIndex}`;
  }
}

export interface SelectionResult {
  targets: Connection[];
  /** Connections excluded now, with a reason for the result UI. */
  skipped: { connection: Connection; reason: string }[];
}

/**
 * Decide which connections receive an update right now, applying enabled/snooze/skip rules.
 * Also clears expired snoozes (and persists that) so state stays tidy.
 */
export async function selectTargets(now: number): Promise<SelectionResult> {
  const list = await listConnections();
  const targets: Connection[] = [];
  const skipped: SelectionResult['skipped'] = [];
  let mutated = false;
  const cleaned = list.map((c) => {
    let conn = c;
    if (conn.snoozeUntil && conn.snoozeUntil <= now) {
      conn = { ...conn, snoozeUntil: undefined };
      mutated = true;
    }
    if (!conn.enabled) {
      skipped.push({ connection: conn, reason: 'disabled' });
    } else if (conn.snoozeUntil && conn.snoozeUntil > now) {
      skipped.push({ connection: conn, reason: 'snoozed' });
    } else if (conn.skipNext) {
      skipped.push({ connection: conn, reason: 'skipped this update' });
    } else {
      targets.push(conn);
    }
    return conn;
  });

  // A fan-out consumes any skipNext flag (it only suppresses this one update).
  const after = cleaned.map((c) => (c.skipNext ? { ...c, skipNext: undefined } : c));
  if (mutated || after.some((c, i) => c !== cleaned[i])) {
    await setLocal('connections', after);
  }
  return { targets, skipped };
}
