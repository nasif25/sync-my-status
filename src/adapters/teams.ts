/**
 * Microsoft Teams adapter — Microsoft Graph via OAuth PKCE (public client, no secret,
 * no server). Robust, documented API. Sets preferred presence + status message.
 * No custom emoji (Graph doesn't support it) — capability flag is false.
 */
import type { Connection, TeamsAuth, UnifiedStatus } from '@/lib/types';
import { toTeamsPresence, toTeamsStatusMessage } from '@/lib/unified-status';
import {
  GRAPH_BASE,
  MS_AUTHORITY,
  MS_SCOPES,
  TEAMS_CLIENT_ID,
  TEAMS_CONFIGURED,
} from '@/config';
import {
  createPkce,
  getRedirectUri,
  launchAuthCodeFlow,
  postToken,
  type TokenResponse,
} from '@/lib/oauth';
import { updateConnection } from '@/lib/registry';
import { AdapterError, type ConnectionInput, type SelfTestResult, type StatusAdapter } from './types';

function nowSec(): number {
  return Math.floor(Date.now() / 1000);
}

function authFromToken(tok: TokenResponse, account?: string): TeamsAuth {
  return {
    kind: 'teams-oauth',
    accessToken: tok.access_token,
    refreshToken: tok.refresh_token ?? '',
    expiresAt: nowSec() + tok.expires_in - 60, // refresh a minute early
    account,
  };
}

/** Returns a valid access token, refreshing + persisting if near expiry. */
async function getAccessToken(conn: Connection): Promise<string> {
  const auth = conn.auth as TeamsAuth;
  if (auth.expiresAt > nowSec()) return auth.accessToken;
  if (!auth.refreshToken) {
    throw new AdapterError('Teams session expired.', 'Reconnect Teams to sign in again.');
  }
  const tok = await postToken(`${MS_AUTHORITY}/token`, {
    grant_type: 'refresh_token',
    refresh_token: auth.refreshToken,
    client_id: TEAMS_CLIENT_ID,
    scope: MS_SCOPES,
  });
  const next = authFromToken(tok, auth.account);
  if (!next.refreshToken) next.refreshToken = auth.refreshToken; // MS may omit on refresh
  await updateConnection(conn.id, { auth: next });
  return next.accessToken;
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
  if (!res.ok && res.status !== 200 && res.status !== 204) {
    const txt = await res.text().catch(() => '');
    throw new AdapterError(`Teams (Graph) error ${res.status}: ${txt.slice(0, 140)}`);
  }
}

async function getMe(token: string): Promise<{ userPrincipalName?: string; displayName?: string }> {
  const res = await fetch(`${GRAPH_BASE}/me`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) return {};
  return (await res.json().catch(() => ({}))) as { userPrincipalName?: string; displayName?: string };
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
    return TEAMS_CONFIGURED;
  },

  async connect(): Promise<ConnectionInput[]> {
    if (!TEAMS_CONFIGURED) {
      throw new AdapterError(
        'Teams is not configured in this build.',
        'The publisher must set an Azure AD client ID (see src/config.ts).',
      );
    }
    const pkce = await createPkce();
    const redirect = getRedirectUri();
    const authorizeUrl =
      `${MS_AUTHORITY}/authorize?` +
      new URLSearchParams({
        client_id: TEAMS_CLIENT_ID,
        response_type: 'code',
        redirect_uri: redirect,
        response_mode: 'query',
        scope: MS_SCOPES,
        state: pkce.state,
        code_challenge: pkce.challenge,
        code_challenge_method: 'S256',
      }).toString();

    const code = await launchAuthCodeFlow(authorizeUrl, pkce.state);
    const tok = await postToken(`${MS_AUTHORITY}/token`, {
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirect,
      client_id: TEAMS_CLIENT_ID,
      code_verifier: pkce.verifier,
    });
    const me = await getMe(tok.access_token);
    const account = me.userPrincipalName ?? me.displayName;
    const auth = authFromToken(tok, account);
    return [
      {
        provider: 'teams',
        label: account ? `Teams (${account})` : 'Microsoft Teams',
        auth,
        dedupeKey: `teams:${account ?? tok.access_token.slice(0, 8)}`,
      },
    ];
  },

  async setStatus(conn: Connection, status: UnifiedStatus) {
    const token = await getAccessToken(conn);
    const now = nowSec();
    await graphPost(token, '/me/presence/setUserPreferredPresence', toTeamsPresence(status, now));
    await graphPost(token, '/me/presence/setStatusMessage', toTeamsStatusMessage(status));
  },

  async clearStatus(conn: Connection) {
    const token = await getAccessToken(conn);
    await graphPost(token, '/me/presence/clearUserPreferredPresence', {});
    await graphPost(token, '/me/presence/setStatusMessage', toTeamsStatusMessage({ presence: 'online', text: '' }));
  },

  async disconnect() {
    // Token simply stops being used; nothing to revoke server-side for this scope.
  },

  async selfTest(conn: Connection): Promise<SelfTestResult> {
    try {
      const token = await getAccessToken(conn);
      const me = await getMe(token);
      return { ok: true, message: `Signed in as ${me.userPrincipalName ?? me.displayName ?? 'user'}.` };
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : 'Teams self-test failed.' };
    }
  },
};
