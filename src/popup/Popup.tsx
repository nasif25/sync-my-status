import { useEffect, useMemo, useState } from 'react';
import type { Connection, FanoutResult, ProviderId, UnifiedStatus } from '@/lib/types';
import { listConnections, updateConnection } from '@/lib/registry';
import { onLocalChange } from '@/lib/storage';
import * as msg from '@/lib/messaging';
import { ProviderBadge } from './ProviderBadge';

// Simplified to two reliable actions across every provider: go Online or Offline.
// (Rich presets / custom status / emoji still live in the codebase but aren't
// surfaced here — DOM-driven providers like Google Chat can't support them reliably.)
const ONLINE_STATUS: UnifiedStatus = { presence: 'online', text: '' };
const OFFLINE_STATUS: UnifiedStatus = { presence: 'away', text: '' };

const PROVIDERS: { id: ProviderId; name: string }[] = [
  { id: 'slack', name: 'Slack' },
  { id: 'teams', name: 'Teams' },
  { id: 'gchat', name: 'Google Chat' },
];

export function Popup() {
  const [connections, setConnections] = useState<Connection[]>([]);
  const [results, setResults] = useState<FanoutResult[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    void refresh();
    const off = onLocalChange('connections', setConnections);
    return off;
  }, []);

  async function refresh() {
    setConnections(await listConnections());
  }

  const hasConnections = connections.length > 0;

  async function apply(status: UnifiedStatus, label: string) {
    setBusy(label);
    setResults(null);
    try {
      const res = await msg.applyStatus(status);
      setResults(res.results);
    } finally {
      setBusy(null);
    }
  }

  async function connect(provider: ProviderId) {
    setBusy(`connect:${provider}`);
    try {
      const res = await msg.connectProvider(provider);
      if (res.error) alert(res.error);
      await refresh();
    } finally {
      setBusy(null);
    }
  }

  async function toggleEnabled(c: Connection) {
    await updateConnection(c.id, { enabled: !c.enabled });
    await refresh();
  }

  const resultByConn = useMemo(() => {
    const m = new Map<string, FanoutResult>();
    results?.forEach((r) => m.set(r.connectionId, r));
    return m;
  }, [results]);

  return (
    <div className="popup">
      <header className="row between">
        <h1>SyncMyStatus</h1>
        <button className="icon" title="Options" onClick={() => chrome.runtime.openOptionsPage()}>
          ⚙
        </button>
      </header>

      {!hasConnections && (
        <div className="empty">
          <p>Connect your first app to get started.</p>
          <div className="connect-row">
            {PROVIDERS.map((p) => (
              <button key={p.id} disabled={busy != null} onClick={() => connect(p.id)}>
                {busy === `connect:${p.id}` ? '…' : `Connect ${p.name}`}
              </button>
            ))}
          </div>
        </div>
      )}

      {hasConnections && (
        <>
          <div className="status-actions">
            <button
              className="status-btn online"
              disabled={busy != null}
              onClick={() => apply(ONLINE_STATUS, 'Online')}
            >
              {busy === 'Online' ? '…' : '🟢 Online'}
            </button>
            <button
              className="status-btn offline"
              disabled={busy != null}
              onClick={() => apply(OFFLINE_STATUS, 'Offline')}
            >
              {busy === 'Offline' ? '…' : '⚫ Offline'}
            </button>
          </div>

          <section className="connections">
            {connections.map((c) => {
              const r = resultByConn.get(c.id);
              return (
                <div className={`conn ${c.enabled ? '' : 'off'}`} key={c.id}>
                  <ProviderBadge provider={c.provider} />
                  <span className="conn-label" title={c.label}>
                    {c.label}
                  </span>
                  {r && <span className={`chip ${r.outcome}`} title={r.message}>{chipText(r)}</span>}
                  <input
                    type="checkbox"
                    checked={c.enabled}
                    onChange={() => toggleEnabled(c)}
                    title={c.enabled ? 'Enabled' : 'Disabled'}
                  />
                </div>
              );
            })}
          </section>

          <footer className="row between">
            <button className="link" onClick={() => chrome.runtime.openOptionsPage()}>
              Manage…
            </button>
          </footer>
        </>
      )}
    </div>
  );
}

function chipText(r: FanoutResult): string {
  if (r.outcome === 'ok') return '✓';
  if (r.outcome === 'skipped') return '–';
  return '✕';
}
