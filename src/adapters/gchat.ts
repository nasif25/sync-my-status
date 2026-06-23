/**
 * Google Chat adapter — no public API, so we drive the real status UI inside a
 * managed background tab on the user's existing Google session.
 *
 * v1 scope: functional presence (DND on/off) + custom status text. No emoji yet.
 * ⚠️ DOM-dependent; selectors live in content/selectors.ts and are self-tested.
 */
import type { Connection, GChatBinding, Presence, UnifiedStatus } from '@/lib/types';
import { runInTab } from '@/lib/tabs';
import { GCHAT_SELECTORS } from '@/content/selectors';
import { gchatApplyInPage, type GChatAction, type GChatDomResult } from '@/content/gchat-dom';
import { AdapterError, type ConnectionInput, type SelfTestResult, type StatusAdapter } from './types';

const chatUrl = (n: number) => `https://mail.google.com/chat/u/${n}/`;
const chatMatch = (n: number) => `https://mail.google.com/chat/u/${n}/*`;

async function runAction(accountIndex: number, action: GChatAction): Promise<GChatDomResult> {
  return runInTab(
    { openUrl: chatUrl(accountIndex), matchPattern: chatMatch(accountIndex) },
    gchatApplyInPage,
    [GCHAT_SELECTORS, action],
  );
}

/** Map unified presence to Google Chat's three availability states. */
function gchatAvailability(presence: Presence): GChatAction['availability'] {
  return presence === 'dnd' ? 'dnd' : presence === 'away' ? 'away' : 'active';
}

export const gchatAdapter: StatusAdapter = {
  id: 'gchat',
  displayName: 'Google Chat',
  capabilities: {
    presence: true,
    statusText: true,
    emoji: false,
    expiry: false,
    multiWorkspace: true, // via Google multi-account index
  },

  available() {
    return true;
  },

  async connect(): Promise<ConnectionInput[]> {
    // Verify we can reach the status UI for the primary account before binding.
    const probe = await runAction(0, { availability: 'active', text: '', probeOnly: true });
    if (!probe?.ok) {
      throw new AdapterError(
        probe?.message ?? 'Could not reach Google Chat.',
        'Open Google Chat in your browser and sign in, then click Connect again.',
      );
    }
    const auth: GChatBinding = { kind: 'gchat-session', accountIndex: 0 };
    return [
      {
        provider: 'gchat',
        label: 'Google Chat',
        auth,
        dedupeKey: 'gchat:0',
      },
    ];
  },

  async setStatus(conn: Connection, status: UnifiedStatus) {
    const auth = conn.auth as GChatBinding;
    const result = await runAction(auth.accountIndex, {
      availability: gchatAvailability(status.presence),
      text: status.text ?? '',
    });
    if (!result?.ok) {
      throw new AdapterError(
        result?.message ?? 'Google Chat update failed.',
        'Run the self-test in Options; Google may have changed its UI.',
      );
    }
  },

  async clearStatus(conn: Connection) {
    const auth = conn.auth as GChatBinding;
    await runAction(auth.accountIndex, { availability: 'active', text: '' });
  },

  async disconnect() {
    // Session-based; nothing to revoke.
  },

  async selfTest(conn: Connection): Promise<SelfTestResult> {
    try {
      const auth = conn.auth as GChatBinding;
      const probe = await runAction(auth.accountIndex, { availability: 'active', text: '', probeOnly: true });
      return { ok: Boolean(probe?.ok), message: probe?.message ?? 'No response from Google Chat.' };
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : 'Google Chat self-test failed.' };
    }
  },
};
