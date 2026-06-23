/**
 * Background service worker — the orchestrator.
 * Receives messages from popup/options, fans status out to enabled connections in
 * parallel, aggregates per-target results, and handles connect/disconnect/self-test.
 */
import type {
  ApplyStatusResponse,
  Connection,
  FanoutResult,
  ProviderId,
  RuntimeMessage,
  UnifiedStatus,
} from '@/lib/types';
import { getAdapter } from '@/adapters';
import { AdapterError } from '@/adapters/types';
import { addConnection, removeConnection, selectTargets, getConnection } from '@/lib/registry';
import { setLocal } from '@/lib/storage';
import { hydrateFromSyncIfEmpty } from '@/lib/preset-store';
import { OFFLINE_STATUS } from '@/lib/presets';

function nowSec(): number {
  return Math.floor(Date.now() / 1000);
}

function errMessage(e: unknown): string {
  if (e instanceof AdapterError) return e.userAction ? `${e.message} ${e.userAction}` : e.message;
  return e instanceof Error ? e.message : 'Unknown error';
}

/** Apply effectiveStatus per connection, respecting per-connection text overrides. */
function statusForConnection(conn: Connection, base: UnifiedStatus): UnifiedStatus {
  if (conn.textOverride && conn.textOverride.trim()) {
    return { ...base, text: conn.textOverride };
  }
  return base;
}

async function fanOut(status: UnifiedStatus): Promise<FanoutResult[]> {
  const { targets, skipped } = await selectTargets(nowSec());

  const applied = await Promise.all(
    targets.map(async (conn): Promise<FanoutResult> => {
      const base = { connectionId: conn.id, provider: conn.provider, label: conn.label };
      try {
        await getAdapter(conn.provider).setStatus(conn, statusForConnection(conn, status));
        return { ...base, outcome: 'ok' };
      } catch (e) {
        return { ...base, outcome: 'error', message: errMessage(e) };
      }
    }),
  );

  const skippedResults: FanoutResult[] = skipped.map(({ connection, reason }) => ({
    connectionId: connection.id,
    provider: connection.provider,
    label: connection.label,
    outcome: 'skipped',
    message: reason,
  }));

  await setLocal('lastStatus', status);
  return [...applied, ...skippedResults];
}

async function handleConnect(provider: ProviderId): Promise<{ added: number; error?: string }> {
  const adapter = getAdapter(provider);
  if (!adapter.available()) {
    return { added: 0, error: `${adapter.displayName} is not available in this build.` };
  }
  try {
    const inputs = await adapter.connect();
    for (const input of inputs) {
      await addConnection({
        provider: input.provider,
        label: input.label,
        auth: input.auth,
        dedupeKey: input.dedupeKey,
      });
    }
    return { added: inputs.length };
  } catch (e) {
    return { added: 0, error: errMessage(e) };
  }
}

async function handleDisconnect(connectionId: string): Promise<void> {
  const conn = await getConnection(connectionId);
  if (conn) {
    try {
      await getAdapter(conn.provider).disconnect(conn);
    } catch {
      /* best-effort */
    }
  }
  await removeConnection(connectionId);
}

async function handleSelfTest(connectionId: string): Promise<{ ok: boolean; message: string }> {
  const conn = await getConnection(connectionId);
  if (!conn) return { ok: false, message: 'Connection not found.' };
  return getAdapter(conn.provider).selfTest(conn);
}

// --- message router ---
chrome.runtime.onMessage.addListener((msg: RuntimeMessage, _sender, sendResponse) => {
  (async () => {
    switch (msg.type) {
      case 'APPLY_STATUS': {
        const results = await fanOut(msg.status);
        sendResponse({ results } satisfies ApplyStatusResponse);
        break;
      }
      case 'SET_ALL_OFFLINE': {
        const results = await fanOut(OFFLINE_STATUS);
        sendResponse({ results } satisfies ApplyStatusResponse);
        break;
      }
      case 'CONNECT': {
        sendResponse(await handleConnect(msg.provider));
        break;
      }
      case 'DISCONNECT': {
        await handleDisconnect(msg.connectionId);
        sendResponse({ ok: true });
        break;
      }
      case 'SELF_TEST': {
        sendResponse(await handleSelfTest(msg.connectionId));
        break;
      }
      default:
        sendResponse({ error: 'Unknown message' });
    }
  })().catch((e) => sendResponse({ error: errMessage(e) }));
  return true; // keep the channel open for async sendResponse
});

chrome.runtime.onInstalled.addListener(() => {
  void hydrateFromSyncIfEmpty();
});
