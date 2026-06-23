/** Shared domain types for SwitchStatus. */

export type ProviderId = 'slack' | 'teams' | 'gchat';

export type Presence = 'online' | 'away' | 'dnd';

/** The provider-agnostic status the orchestrator speaks. Adapters degrade per capability. */
export interface UnifiedStatus {
  presence: Presence;
  text?: string;
  /** Emoji as a shortcode, e.g. ":palm_tree:". Ignored by adapters lacking emoji support. */
  emoji?: string;
  /** Unix seconds. When set + supported, the status auto-clears at this time. */
  expiresAt?: number;
}

export type BuiltinPresetId =
  | 'online'
  | 'away'
  | 'busy'
  | 'meeting'
  | 'commuting'
  | 'focus'
  | 'vacation'
  | 'sick';

export interface Preset {
  /** A BuiltinPresetId for built-ins, or a uuid for user-created ones. */
  id: string;
  builtin: boolean;
  label: string;
  presence: Presence;
  text?: string;
  emoji?: string;
  /** Optional default minutes-from-now to set expiresAt when applied. */
  defaultDurationMins?: number;
}

export interface ProviderCapabilities {
  presence: boolean;
  statusText: boolean;
  emoji: boolean;
  expiry: boolean;
  multiWorkspace: boolean;
}

/** Per-provider auth payloads stored in the connection. */
export interface SlackAuth {
  kind: 'slack-session';
  /** Slack team/workspace id (T0123...). The xoxc token is read live from the page, not stored. */
  teamId: string;
  /** e.g. "acme.slack.com" — the team's web domain for same-origin API calls. */
  teamDomain: string;
}

export interface TeamsAuth {
  kind: 'teams-oauth';
  accessToken: string;
  refreshToken: string;
  /** Unix seconds when the access token expires. */
  expiresAt: number;
  /** The authenticated user's id/email for display. */
  account?: string;
}

export interface GChatBinding {
  kind: 'gchat-session';
  /** Google multi-account index used in /u/<N>/ URLs. */
  accountIndex: number;
  /** Optional account email for display only. */
  account?: string;
}

export type ConnectionAuth = SlackAuth | TeamsAuth | GChatBinding;

export interface Connection {
  id: string;
  provider: ProviderId;
  label: string;
  enabled: boolean;
  auth: ConnectionAuth;
  /** Exclude from the next fan-out only; cleared after. */
  skipNext?: boolean;
  /** Unix seconds; excluded until then, then auto-cleared on read. */
  snoozeUntil?: number;
  /** Optional per-workspace status text override (advanced). */
  textOverride?: string;
}

export type FanoutOutcome = 'ok' | 'skipped' | 'error';

export interface FanoutResult {
  connectionId: string;
  provider: ProviderId;
  label: string;
  outcome: FanoutOutcome;
  /** Present when outcome is 'error' or 'skipped' (reason). */
  message?: string;
}

export interface Settings {
  /** Ask for confirmation before fanning out (default false). */
  confirmBeforeFanout: boolean;
  /** Mirror custom presets to chrome.storage.sync (default false). */
  syncPresets: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  confirmBeforeFanout: false,
  syncPresets: false,
};

/** Messages exchanged between popup/options and the background service worker. */
export type RuntimeMessage =
  | { type: 'APPLY_STATUS'; status: UnifiedStatus }
  | { type: 'CONNECT'; provider: ProviderId }
  | { type: 'DISCONNECT'; connectionId: string }
  | { type: 'SELF_TEST'; connectionId: string }
  | { type: 'SET_ALL_OFFLINE' };

export interface ApplyStatusResponse {
  results: FanoutResult[];
}
