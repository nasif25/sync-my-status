/**
 * Microsoft Teams adapter — session piggyback (no OAuth, no Azure app registration).
 *
 * Reads the MSAL access token that the Teams web app stores in localStorage on
 * teams.microsoft.com, then calls the Graph presence API with it. The token is read
 * live on every call and never persisted — same pattern as the Slack adapter.
 *
 * ⚠️ Relies on MSAL.js localStorage cache structure; can break if Teams changes it.
 *    Kept isolated here; failures surface a clear "open Teams in browser" message.
 */
import type { Connection, TeamsAuth, UnifiedStatus } from '@/lib/types';
import { toTeamsPresence, toTeamsStatusMessage } from '@/lib/unified-status';
import { GRAPH_BASE } from '@/config';
import { runInTab } from '@/lib/tabs';
import { AdapterError, type ConnectionInput, type SelfTestResult, type StatusAdapter } from './types';

const TEAMS_URL = 'https://teams.microsoft.com';
const TEAMS_MATCH = 'https://teams.microsoft.com/*';

interface TeamsSession {
  token: string;
  account: string;
}

/** Runs in the Teams tab (MAIN world). Finds a valid Graph access token in the MSAL cache. */
function readTeamsTokenInPage(): TeamsSession | null {
  try {
    const now = Math.floor(Date.now() / 1000);
    let best: (TeamsSession & { expiresAt: number }) | null = null;
    for (const key of Object.keys(localStorage)) {
      if (!key.toLowerCase().includes('accesstoken')) continue;
      try {
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const entry = JSON.parse(raw) as {
          secret?: string;
          target?: string;
          expiresOn?: string;
          homeAccountId?: string;
          credentialType?: string;
        };
        if (!entry?.secret || entry.credentialType !== 'AccessToken') continue;
        const target = (entry.target ?? '').toLowerCase();
        if (!target.includes('graph.microsoft.com') && !target.includes('presence')) continue;
        const exp = parseInt(entry.expiresOn ?? '0', 10);
        if (exp < now) continue;
        if (best && exp <= best.expiresAt) continue;
        // Extract account info from JWT payload
        let account = entry.homeAccountId ?? '';
        try {
          const payload = JSON.parse(atob(entry.secret.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
          account = (payload.upn ?? payload.preferred_username ?? payload.name ?? account) as string;
        } catch { /* keep homeAccountId */ }
        best = { token: entry.secret, account, expiresAt: exp };
      } catch { continue; }
    }
    return best ? { token: best.token, account: best.account } : null;
  } catch {
    return null;
  }
}

async function getTeamsToken(): Promise<TeamsSession> {
  const session = await runInTab(
    { openUrl: TEAMS_URL, matchPattern: TEAMS_MATCH },
    readTeamsTokenInPage,
    [],
  );
  if (!session) {
    throw new AdapterError(
      'No active Teams session found.',
      'Open Microsoft Teams in your browser (teams.microsoft.com) and sign in, then try again.',
    );
  }
  return session;
}

async function graphPost(token: string, path: string, body: unknown): Promise<void> {
  const res = await fetch(`${GRAPH_BASE}${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!res.ok && res.status !== 204) {
    const txt = await res.text().catch(() => '');
    throw new AdapterError(`Teams (Graph) error ${res.status}: ${txt.slice(0, 140)}`);
  }
}

export const teamsAdapter: StatusAdapter = {
  id: 'teams',
  displayName: 'Microsoft Teams',
  capabilities: {
    presence: true,
    statusText: true,
    emoji: false,
    expiry: true,
    multiWorkspace: true,
  },

  available() {
    return true;
  },

  async connect(): Promise<ConnectionInput[]> {
    const session = await getTeamsToken();
    const auth: TeamsAuth = { kind: 'teams-session', account: session.account };
    return [
      {
        provider: 'teams',
        label: session.account ? `Teams (${session.account})` : 'Microsoft Teams',
        auth,
        dedupeKey: `teams:${session.account}`,
      },
    ];
  },

  async setStatus(_conn: Connection, status: UnifiedStatus) {
    const { token } = await getTeamsToken();
    const now = Math.floor(Date.now() / 1000);
    await graphPost(token, '/me/presence/setUserPreferredPresence', toTeamsPresence(status, now));
    await graphPost(token, '/me/presence/setStatusMessage', toTeamsStatusMessage(status));
  },

  async clearStatus(_conn: Connection) {
    const { token } = await getTeamsToken();
    await graphPost(token, '/me/presence/clearUserPreferredPresence', {});
    await graphPost(token, '/me/presence/setStatusMessage', toTeamsStatusMessage({ presence: 'online', text: '' }));
  },

  async disconnect() {
    // Session-based; nothing to revoke.
  },

  async selfTest(_conn: Connection): Promise<SelfTestResult> {
    try {
      const { token, account } = await getTeamsToken();
      const res = await fetch(`${GRAPH_BASE}/me`, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new AdapterError(`Graph /me returned ${res.status}`);
      return { ok: true, message: `Signed in as ${account || 'unknown'}.` };
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : 'Teams self-test failed.' };
    }
  },
};
