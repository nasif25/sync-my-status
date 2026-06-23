/**
 * Microsoft Teams adapter — Unified Presence Service (UPS) replay.
 *
 * The Teams web client sets presence via PUT .../v1/me/forceavailability/ (the UPS),
 * NOT via Microsoft Graph. We:
 *   1. Capture the Authorization token Teams sends to the UPS (done in the background
 *      service worker via webRequest — see background/index.ts).
 *   2. Replay a forceavailability call from *inside* the Teams tab, so it rides the
 *      page's exact session/cookies/proxy path (critical for MCAS-proxied orgs).
 *
 * Works for normal Teams (presence.teams.microsoft.com) and MCAS-proxied orgs
 * (teams.microsoft.com.mcas.ms/ups/...) alike.
 *
 * Note: this path sets presence (Available/Away/Busy/DND) only — Teams' custom status
 * *message* text uses a separate service we don't drive yet.
 */
import type { Connection, TeamsAuth, UnifiedStatus } from '@/lib/types';
import { toTeamsPresence } from '@/lib/unified-status';
import { waitForComplete, delay } from '@/lib/tabs';
import { AdapterError, type ConnectionInput, type SelfTestResult, type StatusAdapter } from './types';

const TEAMS_PATTERNS = [
  'https://teams.microsoft.com/*',
  'https://teams.microsoft.com.mcas.ms/*',
];
const TEAMS_OPEN_URL = 'https://teams.microsoft.com';
const CAPTURE_TTL_MS = 30 * 60 * 1000; // tokens refresh via polling; treat older than this as stale
const CAPTURE_WAIT_MS = 25000; // how long to wait for the page to make a UPS call we can capture

interface PresenceCapture {
  origin: string;
  pathPrefix: string;
  search: string;
  auth: string;
  at: number;
}

interface TeamsTab {
  tabId: number;
  opened: boolean;
}

/** Find an open Teams tab (normal or MCAS), or open a hidden background one. */
async function openTeamsTab(): Promise<TeamsTab> {
  for (const pattern of TEAMS_PATTERNS) {
    const tabs = await chrome.tabs.query({ url: pattern });
    const tab = tabs.find((t) => t.id != null);
    if (tab?.id != null) return { tabId: tab.id, opened: false };
  }
  const tab = await chrome.tabs.create({ url: TEAMS_OPEN_URL, active: false });
  if (tab.id == null) throw new AdapterError('Could not open a Teams tab.');
  await waitForComplete(tab.id); // waits through any MCAS redirect
  await delay(2000); // let the client boot and start polling presence
  return { tabId: tab.id, opened: true };
}

async function closeIfOpened(tab: TeamsTab): Promise<void> {
  if (tab.opened) {
    try { await chrome.tabs.remove(tab.tabId); } catch { /* already gone */ }
  }
}

/** Poll storage until the background listener captures a fresh UPS token (or time out). */
async function waitForCapture(maxMs = CAPTURE_WAIT_MS): Promise<PresenceCapture> {
  const deadline = Date.now() + maxMs;
  for (;;) {
    const { teams_presence_capture: cap } = await chrome.storage.session.get('teams_presence_capture');
    const c = cap as PresenceCapture | undefined;
    if (c?.auth && Date.now() - c.at < CAPTURE_TTL_MS) return c;
    if (Date.now() >= deadline) {
      throw new AdapterError(
        'Could not read your Teams presence session.',
        'Open Microsoft Teams in your browser and make sure you are signed in, then try again.',
      );
    }
    await delay(500);
  }
}

/**
 * Runs in the Teams tab (MAIN world). Replays a UPS call with the captured token,
 * riding the page's own session/cookies/proxy. Returns the HTTP outcome.
 */
async function callUpsInPage(
  cap: PresenceCapture,
  method: string,
  body: unknown,
): Promise<{ ok: boolean; status: number; text: string }> {
  try {
    const url = cap.origin + cap.pathPrefix + 'forceavailability/' + (cap.search || '');
    const headers: Record<string, string> = { Authorization: cap.auth };
    if (body != null) headers['Content-Type'] = 'application/json';
    const res = await fetch(url, {
      method,
      headers,
      body: body != null ? JSON.stringify(body) : undefined,
      credentials: 'include',
    });
    const text = res.ok ? '' : (await res.text().catch(() => '')).slice(0, 200);
    return { ok: res.ok, status: res.status, text };
  } catch (e) {
    return { ok: false, status: 0, text: e instanceof Error ? e.message : String(e) };
  }
}

/** Runs in the Teams tab (MAIN world). Reads a stable account identity from MSAL. */
function readTeamsIdentityInPage(): { homeId: string; username: string } {
  try {
    const keysRaw = localStorage.getItem('msal.2.account.keys');
    const homeId = (keysRaw ? (JSON.parse(keysRaw) as string[])[0] : '') ?? '';
    let username = '';
    try {
      const acct = homeId ? localStorage.getItem(homeId) : null;
      if (acct) {
        const p = JSON.parse(acct) as { username?: string; name?: string };
        username = p.username ?? p.name ?? '';
      }
    } catch { /* account entry may be encrypted; homeId is enough */ }
    return { homeId, username };
  } catch {
    return { homeId: '', username: '' };
  }
}

async function setPresence(tab: TeamsTab, cap: PresenceCapture, method: string, body: unknown): Promise<void> {
  const [result] = await chrome.scripting.executeScript({
    target: { tabId: tab.tabId },
    world: 'MAIN',
    func: callUpsInPage,
    args: [cap, method, body],
  });
  const r = result?.result as { ok: boolean; status: number; text: string } | undefined;
  if (!r?.ok) {
    throw new AdapterError(`Teams presence update failed (${r?.status ?? '?'})${r?.text ? `: ${r.text}` : ''}`);
  }
}

export const teamsAdapter: StatusAdapter = {
  id: 'teams',
  displayName: 'Microsoft Teams',
  capabilities: {
    presence: true,
    statusText: false, // UPS message text not wired up yet
    emoji: false,
    expiry: false,
    multiWorkspace: true,
  },

  available() {
    return true;
  },

  async connect(): Promise<ConnectionInput[]> {
    const tab = await openTeamsTab();
    try {
      await waitForCapture(); // confirm we can read the presence session before saving
      const [result] = await chrome.scripting.executeScript({
        target: { tabId: tab.tabId },
        world: 'MAIN',
        func: readTeamsIdentityInPage,
      });
      const id = result?.result as { homeId: string; username: string } | undefined;
      const account = id?.username || id?.homeId || '';
      const auth: TeamsAuth = { kind: 'teams-session', account };
      return [
        {
          provider: 'teams',
          label: id?.username ? `Teams (${id.username})` : 'Microsoft Teams',
          auth,
          dedupeKey: `teams:${account || 'default'}`,
        },
      ];
    } finally {
      await closeIfOpened(tab);
    }
  },

  async setStatus(_conn: Connection, status: UnifiedStatus) {
    const tab = await openTeamsTab();
    try {
      const cap = await waitForCapture();
      const { availability, activity } = toTeamsPresence(status, Math.floor(Date.now() / 1000));
      await setPresence(tab, cap, 'PUT', { availability, activity });
    } finally {
      await closeIfOpened(tab);
    }
  },

  async clearStatus(_conn: Connection) {
    const tab = await openTeamsTab();
    try {
      const cap = await waitForCapture();
      // DELETE clears any forced presence, returning Teams to its automatic state.
      await setPresence(tab, cap, 'DELETE', null);
    } finally {
      await closeIfOpened(tab);
    }
  },

  async disconnect() {
    // Session-based; nothing to revoke.
  },

  async selfTest(_conn: Connection): Promise<SelfTestResult> {
    const tab = await openTeamsTab();
    try {
      const cap = await waitForCapture();
      return {
        ok: true,
        message: `Teams presence session reachable via ${new URL(cap.origin).hostname}.`,
      };
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : 'Teams self-test failed.' };
    } finally {
      await closeIfOpened(tab);
    }
  },
};
