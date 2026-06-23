import { useEffect, useState } from 'react';
import type { Connection, Preset, Presence, ProviderId, Settings } from '@/lib/types';
import { listConnections, updateConnection } from '@/lib/registry';
import {
  addCustomPreset,
  deleteCustomPreset,
  listCustomPresets,
  updateCustomPreset,
} from '@/lib/preset-store';
import { BUILTIN_PRESETS } from '@/lib/presets';
import { getLocal, setLocal } from '@/lib/storage';
import { renderEmoji } from '@/lib/emoji';
import { ALL_ADAPTERS } from '@/adapters';
import * as msg from '@/lib/messaging';
import { ProviderBadge } from '@/popup/ProviderBadge';

const PROVIDERS: { id: ProviderId; name: string }[] = [
  { id: 'slack', name: 'Slack' },
  { id: 'teams', name: 'Microsoft Teams' },
  { id: 'gchat', name: 'Google Chat' },
];

export function Options() {
  const [connections, setConnections] = useState<Connection[]>([]);
  const [custom, setCustom] = useState<Preset[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [testResult, setTestResult] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    void refresh();
  }, []);

  async function refresh() {
    setConnections(await listConnections());
    setCustom(await listCustomPresets());
    setSettings(await getLocal('settings'));
  }

  async function connect(provider: ProviderId) {
    setBusy(`connect:${provider}`);
    try {
      const res = await msg.connectProvider(provider);
      if (res.error) alert(res.error);
      else if (res.added === 0) alert('No new workspaces found.');
      await refresh();
    } finally {
      setBusy(null);
    }
  }

  async function disconnect(c: Connection) {
    if (!confirm(`Disconnect "${c.label}"?`)) return;
    await msg.disconnectConnection(c.id);
    await refresh();
  }

  async function runSelfTest(c: Connection) {
    setBusy(`test:${c.id}`);
    try {
      const r = await msg.selfTest(c.id);
      setTestResult((prev) => ({ ...prev, [c.id]: `${r.ok ? '✓' : '✕'} ${r.message}` }));
    } finally {
      setBusy(null);
    }
  }

  async function patchConn(c: Connection, patch: Partial<Connection>) {
    await updateConnection(c.id, patch);
    await refresh();
  }

  async function saveSettings(patch: Partial<Settings>) {
    const next = { ...(settings as Settings), ...patch };
    setSettings(next);
    await setLocal('settings', next);
  }

  return (
    <div className="options">
      <h1>SyncMyStatus — Options</h1>

      <section className="card">
        <h2>Connections</h2>
        <p className="muted">
          Connect any subset; add or remove anytime. Slack & Google Chat use your existing
          browser session — make sure you're signed into them in this browser.
        </p>
        <div className="connect-row">
          {PROVIDERS.map((p) => {
            const adapter = ALL_ADAPTERS.find((a) => a.id === p.id)!;
            const disabled = busy != null || !adapter.available();
            return (
              <button key={p.id} disabled={disabled} onClick={() => connect(p.id)}>
                {busy === `connect:${p.id}` ? '…' : `+ ${p.name}`}
              </button>
            );
          })}
        </div>
        {!ALL_ADAPTERS.find((a) => a.id === 'teams')!.available() && (
          <p className="warn">
            Teams is disabled: no Azure client ID configured in this build (see src/config.ts).
          </p>
        )}

        <div className="conn-list">
          {connections.length === 0 && <p className="muted">No connections yet.</p>}
          {connections.map((c) => (
            <div className="conn-row" key={c.id}>
              <div className="conn-main">
                <ProviderBadge provider={c.provider} />
                <input
                  className="label-edit"
                  value={c.label}
                  onChange={(e) => setConnections((cs) => cs.map((x) => (x.id === c.id ? { ...x, label: e.target.value } : x)))}
                  onBlur={(e) => patchConn(c, { label: e.target.value })}
                />
                <label className="switch">
                  <input type="checkbox" checked={c.enabled} onChange={() => patchConn(c, { enabled: !c.enabled })} />
                  <span>{c.enabled ? 'Enabled' : 'Disabled'}</span>
                </label>
                <button disabled={busy != null} onClick={() => runSelfTest(c)}>
                  {busy === `test:${c.id}` ? '…' : 'Self-test'}
                </button>
                <button className="danger" onClick={() => disconnect(c)}>
                  Remove
                </button>
              </div>
              <details className="advanced">
                <summary>Advanced</summary>
                <label>
                  Status text override (this workspace only)
                  <input
                    placeholder="(use the chosen status text)"
                    defaultValue={c.textOverride ?? ''}
                    onBlur={(e) => patchConn(c, { textOverride: e.target.value || undefined })}
                  />
                </label>
              </details>
              {testResult[c.id] && <div className="test-result">{testResult[c.id]}</div>}
            </div>
          ))}
        </div>
      </section>

      <CustomPresets custom={custom} onChange={refresh} setCustom={setCustom} />

      <section className="card">
        <h2>Preferences</h2>
        {settings && (
          <>
            <label className="pref">
              <input
                type="checkbox"
                checked={settings.confirmBeforeFanout}
                onChange={(e) => saveSettings({ confirmBeforeFanout: e.target.checked })}
              />
              Confirm before updating all apps
            </label>
            <label className="pref">
              <input
                type="checkbox"
                checked={settings.syncPresets}
                onChange={(e) => saveSettings({ syncPresets: e.target.checked })}
              />
              Sync my custom presets across this browser profile
            </label>
          </>
        )}
      </section>

      <section className="card">
        <h2>Built-in presets</h2>
        <p className="muted">These ship with the app and can't be removed.</p>
        <div className="builtins">
          {BUILTIN_PRESETS.map((p) => (
            <span className="builtin-chip" key={p.id}>
              {renderEmoji(p.emoji) || '•'} {p.label}
            </span>
          ))}
        </div>
      </section>
    </div>
  );
}

function CustomPresets({
  custom,
  setCustom,
  onChange,
}: {
  custom: Preset[];
  setCustom: (p: Preset[]) => void;
  onChange: () => Promise<void>;
}) {
  const [label, setLabel] = useState('');
  const [text, setText] = useState('');
  const [emoji, setEmoji] = useState('');
  const [presence, setPresence] = useState<Presence>('away');

  async function add() {
    if (!label.trim()) return;
    await addCustomPreset({ label: label.trim(), text: text.trim() || undefined, emoji: emoji.trim() || undefined, presence });
    setLabel('');
    setText('');
    setEmoji('');
    await onChange();
  }

  async function remove(id: string) {
    await deleteCustomPreset(id);
    await onChange();
  }

  async function rename(id: string, newLabel: string) {
    await updateCustomPreset(id, { label: newLabel });
    await onChange();
  }

  return (
    <section className="card">
      <h2>My presets</h2>
      <p className="muted">Saved in your browser until you delete them.</p>
      <div className="conn-list">
        {custom.length === 0 && <p className="muted">No custom presets yet.</p>}
        {custom.map((p) => (
          <div className="conn-row" key={p.id}>
            <div className="conn-main">
              <span className="pemoji">{renderEmoji(p.emoji) || '•'}</span>
              <input
                className="label-edit"
                value={p.label}
                onChange={(e) => setCustom(custom.map((x) => (x.id === p.id ? { ...x, label: e.target.value } : x)))}
                onBlur={(e) => rename(p.id, e.target.value)}
              />
              <span className="muted">{p.presence}{p.text ? ` · "${p.text}"` : ''}</span>
              <button className="danger" onClick={() => remove(p.id)}>
                Delete
              </button>
            </div>
          </div>
        ))}
      </div>
      <div className="new-preset">
        <input placeholder="Label" value={label} onChange={(e) => setLabel(e.target.value)} />
        <input placeholder="Status text" value={text} onChange={(e) => setText(e.target.value)} />
        <input className="emoji-in" placeholder="🙂 / :emoji:" value={emoji} onChange={(e) => setEmoji(e.target.value)} />
        <select value={presence} onChange={(e) => setPresence(e.target.value as Presence)}>
          <option value="online">online</option>
          <option value="away">away</option>
          <option value="dnd">dnd</option>
        </select>
        <button onClick={add}>+ Add preset</button>
      </div>
    </section>
  );
}
