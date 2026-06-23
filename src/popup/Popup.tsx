import { useEffect, useMemo, useState } from 'react';
import type { Connection, FanoutResult, Preset, ProviderId, UnifiedStatus } from '@/lib/types';
import { listPresets } from '@/lib/preset-store';
import { listConnections, updateConnection } from '@/lib/registry';
import { resolvePresetWithEnd } from '@/lib/presets';
import { renderEmoji } from '@/lib/emoji';
import { onLocalChange } from '@/lib/storage';
import * as msg from '@/lib/messaging';
import { ProviderBadge } from './ProviderBadge';

type DurationKey = 'none' | '30m' | '1h' | '4h' | 'tomorrow';

const DURATIONS: { key: DurationKey; label: string }[] = [
  { key: 'none', label: 'No end' },
  { key: '30m', label: '30 min' },
  { key: '1h', label: '1 hour' },
  { key: '4h', label: '4 hours' },
  { key: 'tomorrow', label: 'Tomorrow' },
];

function endUnixFor(key: DurationKey): number | undefined {
  const now = Date.now();
  switch (key) {
    case '30m':
      return Math.floor((now + 30 * 60_000) / 1000);
    case '1h':
      return Math.floor((now + 60 * 60_000) / 1000);
    case '4h':
      return Math.floor((now + 4 * 60 * 60_000) / 1000);
    case 'tomorrow': {
      const d = new Date();
      d.setDate(d.getDate() + 1);
      d.setHours(9, 0, 0, 0);
      return Math.floor(d.getTime() / 1000);
    }
    default:
      return undefined;
  }
}

const PROVIDERS: { id: ProviderId; name: string }[] = [
  { id: 'slack', name: 'Slack' },
  { id: 'teams', name: 'Teams' },
  { id: 'gchat', name: 'Google Chat' },
];

export function Popup() {
  const [presets, setPresets] = useState<Preset[]>([]);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [duration, setDuration] = useState<DurationKey>('none');
  const [results, setResults] = useState<FanoutResult[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [customOpen, setCustomOpen] = useState(false);
  const [customText, setCustomText] = useState('');
  const [customEmoji, setCustomEmoji] = useState('');
  const [snoozeMenu, setSnoozeMenu] = useState<string | null>(null);

  useEffect(() => {
    void refresh();
    const off = onLocalChange('connections', setConnections);
    return off;
  }, []);

  async function refresh() {
    setPresets(await listPresets());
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

  async function applyPreset(p: Preset) {
    await apply(resolvePresetWithEnd(p, endUnixFor(duration)), p.label);
  }

  async function applyCustom() {
    const status: UnifiedStatus = {
      presence: 'away',
      text: customText.trim(),
      emoji: customEmoji.trim() || undefined,
      expiresAt: endUnixFor(duration),
    };
    await apply(status, 'Custom');
    setCustomOpen(false);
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

  async function setSnooze(c: Connection, kind: 'skipNext' | '1h' | 'tomorrow' | 'clear') {
    if (kind === 'skipNext') await updateConnection(c.id, { skipNext: true });
    else if (kind === '1h') await updateConnection(c.id, { snoozeUntil: Math.floor((Date.now() + 3_600_000) / 1000) });
    else if (kind === 'tomorrow') await updateConnection(c.id, { snoozeUntil: endUnixFor('tomorrow') });
    else await updateConnection(c.id, { snoozeUntil: undefined, skipNext: undefined });
    setSnoozeMenu(null);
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
        <h1>SwitchStatus</h1>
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
          <label className="duration">
            <span>End&nbsp;time</span>
            <select value={duration} onChange={(e) => setDuration(e.target.value as DurationKey)}>
              {DURATIONS.map((d) => (
                <option key={d.key} value={d.key}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>

          <div className="presets">
            {presets.map((p) => (
              <button
                key={p.id}
                className="preset"
                disabled={busy != null}
                onClick={() => applyPreset(p)}
                title={p.text || p.label}
              >
                <span className="pemoji">{renderEmoji(p.emoji) || '•'}</span>
                <span className="plabel">{busy === p.label ? '…' : p.label}</span>
              </button>
            ))}
          </div>

          <div className="custom">
            <button className="link" onClick={() => setCustomOpen((v) => !v)}>
              {customOpen ? '▾ Custom status' : '▸ Custom status'}
            </button>
            {customOpen && (
              <div className="custom-form">
                <input
                  placeholder="Status text"
                  value={customText}
                  onChange={(e) => setCustomText(e.target.value)}
                />
                <input
                  className="emoji-in"
                  placeholder="🙂"
                  value={customEmoji}
                  onChange={(e) => setCustomEmoji(e.target.value)}
                />
                <button onClick={applyCustom} disabled={busy != null}>
                  Apply
                </button>
              </div>
            )}
          </div>

          <section className="connections">
            {connections.map((c) => {
              const r = resultByConn.get(c.id);
              return (
                <div className={`conn ${c.enabled ? '' : 'off'}`} key={c.id}>
                  <ProviderBadge provider={c.provider} />
                  <span className="conn-label" title={c.label}>
                    {c.label}
                    {c.snoozeUntil ? ' · snoozed' : c.skipNext ? ' · skip next' : ''}
                  </span>
                  {r && <span className={`chip ${r.outcome}`} title={r.message}>{chipText(r)}</span>}
                  <button className="mini" onClick={() => setSnoozeMenu(snoozeMenu === c.id ? null : c.id)}>
                    ⋯
                  </button>
                  <input
                    type="checkbox"
                    checked={c.enabled}
                    onChange={() => toggleEnabled(c)}
                    title={c.enabled ? 'Enabled' : 'Disabled'}
                  />
                  {snoozeMenu === c.id && (
                    <div className="snooze-menu">
                      <button onClick={() => setSnooze(c, 'skipNext')}>Skip next update</button>
                      <button onClick={() => setSnooze(c, '1h')}>Snooze 1 hour</button>
                      <button onClick={() => setSnooze(c, 'tomorrow')}>Snooze until tomorrow</button>
                      <button onClick={() => setSnooze(c, 'clear')}>Clear snooze/skip</button>
                    </div>
                  )}
                </div>
              );
            })}
          </section>

          <footer className="row between">
            <button className="link" onClick={() => apply({ presence: 'away', text: '' }, 'Offline')}>
              Set all offline
            </button>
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
