/** Adapter registry — the only place that knows the concrete adapters. */
import type { ProviderId } from '@/lib/types';
import type { StatusAdapter } from './types';
import { slackAdapter } from './slack';
import { teamsAdapter } from './teams';
import { gchatAdapter } from './gchat';

export const ADAPTERS: Record<ProviderId, StatusAdapter> = {
  slack: slackAdapter,
  teams: teamsAdapter,
  gchat: gchatAdapter,
};

export const ALL_ADAPTERS: StatusAdapter[] = [slackAdapter, teamsAdapter, gchatAdapter];

export function getAdapter(provider: ProviderId): StatusAdapter {
  return ADAPTERS[provider];
}

export * from './types';
