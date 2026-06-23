/**
 * Slack adapter — session piggyback (no OAuth, no secret, no server).
 *
 * Reads the per-workspace session token (xoxc-) that the Slack web client stores in
 * localStorage on app.slack.com, then calls Slack's web API from the background worker
 * (which has *.slack.com host permission) with credentials:'include' so the `d` cookie
 * is sent. Tokens are read live each time (they rotate) and never persisted.
 *
 * ⚠️ This relies on an undocumented client surface and can break if Slack changes it.
 *    Kept isolated here; failures surface a clear "sign into Slack" message.
 */
import type { Connection, SlackAuth, UnifiedStatus } from '@/lib/types';
import { slackPresence, toSlackProfile } from '@/lib/unified-status';
import { runInTab } from '@/lib/tabs';
import { AdapterError, type ConnectionInput, type SelfTestResult, type StatusAdapter } from './types';

const APP_URL = 'https://app.slack.com/client';
const APP_MATCH = 'https://app.slack.com/*';

interface SlackTeam {
  id: string;
  name: string;
  domain: string; // host, e.g. "acme.slack.com"
  token: string; // xoxc-...
}

/** Runs in the page (MAIN world) on app.slack.com. Parses Slack's localConfig_v2. */
function readSlackTeamsInPage(): Array<{ id: string; name: string; domain: string; token: string }> {
  try {
    const raw = window.localStorage.getItem('localConfig_v2');
    if (!raw) return [];
    const cfg = JSON.parse(raw) as {
      teams?: Record<string, { name?: string; domain?: string; url?: string; token?: string }>;
    };
    const out: Array<{ id: string; name: string; domain: string; token: string }> = [];
    for (const [id, t] of Object.entries(cfg.teams ?? {})) {
      if (!t?.token) continue;
      // domain is the workspace slug; the web API host is <slug>.slack.com
      const host = t.domain ? `${t.domain}.slack.com` : new URL(t.url ?? 'https://slack.com').host;
      out.push({ id, name: t.name ?? t.domain ?? id, domain: host, token: t.token });
    }
    return out;
  } catch {
    return [];
  }
}

async function readSlackTeams(): Promise<SlackTeam[]> {
  return runInTab(
    { openUrl: APP_URL, matchPattern: APP_MATCH },
    readSlackTeamsInPage,
    [],
  );
}

async function tokenForTeam(teamId: string): Promise<{ token: string; host: string }> {
  const teams = await readSlackTeams();
  const team = teams.find((t) => t.id === teamId);
  if (!team) {
    throw new AdapterError(
      'Slack workspace not found in your browser session.',
      'Sign into this Slack workspace in your browser, then try again.',
    );
  }
  return { token: team.token, host: team.domain };
}

async function slackPost(
  host: string,
  method: string,
  fields: Record<string, string>,
): Promise<void> {
  const body = new URLSearchParams(fields);
  const res = await fetch(`https://${host}/api/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=utf-8' },
    body,
    credentials: 'include',
  });
  const json = (await res.json().catch(() => ({ ok: false, error: 'bad_response' }))) as {
    ok: boolean;
    error?: string;
  };
  if (!json.ok) {
    if (json.error === 'not_authed' || json.error === 'invalid_auth') {
      throw new AdapterError(
        'Slack session expired.',
        'Open Slack in your browser and sign in, then try again.',
      );
    }
    throw new AdapterError(`Slack API error: ${json.error ?? 'unknown'}`);
  }
}

async function applyStatus(auth: SlackAuth, status: UnifiedStatus): Promise<void> {
  const { token, host } = await tokenForTeam(auth.teamId);
  const profile = toSlackProfile(status);
  await slackPost(host, 'users.profile.set', { token, profile: JSON.stringify(profile) });
  await slackPost(host, 'users.setPresence', { token, presence: slackPresence(status.presence) });
}

export const slackAdapter: StatusAdapter = {
  id: 'slack',
  displayName: 'Slack',
  capabilities: {
    presence: true,
    statusText: true,
    emoji: true,
    expiry: true,
    multiWorkspace: true,
  },

  available() {
    return true;
  },

  async connect(): Promise<ConnectionInput[]> {
    const teams = await readSlackTeams();
    if (!teams.length) {
      throw new AdapterError(
        'No signed-in Slack workspaces found.',
        'Open Slack in your browser (app.slack.com) and sign in, then click Connect again.',
      );
    }
    return teams.map((t): ConnectionInput => {
      const auth: SlackAuth = { kind: 'slack-session', teamId: t.id, teamDomain: t.domain };
      return {
        provider: 'slack',
        label: t.name,
        auth,
        dedupeKey: `slack:${t.id}`,
      };
    });
  },

  async setStatus(conn: Connection, status: UnifiedStatus) {
    await applyStatus(conn.auth as SlackAuth, status);
  },

  async clearStatus(conn: Connection) {
    await applyStatus(conn.auth as SlackAuth, { presence: 'online', text: '', emoji: '' });
  },

  async disconnect() {
    // Nothing to revoke — we never created credentials. Registry removal handles the rest.
  },

  async selfTest(conn: Connection): Promise<SelfTestResult> {
    try {
      const { token, host } = await tokenForTeam((conn.auth as SlackAuth).teamId);
      await slackPost(host, 'auth.test', { token });
      return { ok: true, message: 'Slack session is valid.' };
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : 'Slack self-test failed.' };
    }
  },
};
