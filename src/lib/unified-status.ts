/** Pure mappings from UnifiedStatus to each provider's vocabulary (unit-tested). */
import type { Presence, UnifiedStatus } from './types';

// --- Slack ---

/** Slack presence API only supports auto|away. dnd maps to away (+ emoji/text convey intent). */
export function slackPresence(presence: Presence): 'auto' | 'away' {
  return presence === 'online' ? 'auto' : 'away';
}

export interface SlackProfilePayload {
  status_text: string;
  status_emoji: string;
  status_expiration: number;
}

export function toSlackProfile(s: UnifiedStatus): SlackProfilePayload {
  return {
    status_text: s.text ?? '',
    status_emoji: s.emoji ?? '',
    status_expiration: s.expiresAt ?? 0,
  };
}

// --- Microsoft Teams (Graph) ---

export type GraphAvailability =
  | 'Available'
  | 'Busy'
  | 'DoNotDisturb'
  | 'BeRightBack'
  | 'Away'
  | 'Offline';

export type GraphActivity = GraphAvailability | 'InAMeeting' | 'Focusing';

export interface TeamsPresencePayload {
  availability: GraphAvailability;
  activity: GraphActivity;
  /** ISO-8601 duration, e.g. "PT1H". Omitted when no expiry. */
  expirationDuration?: string;
}

export function toTeamsPresence(s: UnifiedStatus, now: number): TeamsPresencePayload {
  let availability: GraphAvailability;
  switch (s.presence) {
    case 'online':
      availability = 'Available';
      break;
    case 'dnd':
      availability = 'DoNotDisturb';
      break;
    case 'away':
    default:
      availability = 'Away';
      break;
  }
  const payload: TeamsPresencePayload = { availability, activity: availability };
  if (s.expiresAt && s.expiresAt > now) {
    payload.expirationDuration = secondsToIsoDuration(s.expiresAt - now);
  }
  return payload;
}

export interface TeamsStatusMessagePayload {
  statusMessage: {
    message: { content: string; contentType: 'text' };
    expiryDateTime?: { dateTime: string; timeZone: 'UTC' };
  };
}

export function toTeamsStatusMessage(s: UnifiedStatus): TeamsStatusMessagePayload {
  const payload: TeamsStatusMessagePayload = {
    statusMessage: { message: { content: s.text ?? '', contentType: 'text' } },
  };
  if (s.expiresAt && s.expiresAt > 0) {
    payload.statusMessage.expiryDateTime = {
      dateTime: new Date(s.expiresAt * 1000).toISOString().replace(/\.\d{3}Z$/, ''),
      timeZone: 'UTC',
    };
  }
  return payload;
}

/** Convert whole seconds to an ISO-8601 duration like PT1H30M. Minimum PT1M. */
export function secondsToIsoDuration(seconds: number): string {
  const total = Math.max(60, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  let out = 'PT';
  if (h) out += `${h}H`;
  if (m) out += `${m}M`;
  return out === 'PT' ? 'PT1M' : out;
}

// --- Google Chat ---

/** Google Chat (v1): we only express available vs not-available (DND). */
export function gchatDnd(presence: Presence): boolean {
  return presence !== 'online';
}
