/** The single interface every provider implements. */
import type {
  Connection,
  ConnectionAuth,
  ProviderCapabilities,
  ProviderId,
  UnifiedStatus,
} from '@/lib/types';

/** What an adapter's connect() yields — one entry per discovered workspace/account. */
export interface ConnectionInput {
  provider: ProviderId;
  label: string;
  auth: ConnectionAuth;
  /** Stable key for de-dup (provider + workspace identity). */
  dedupeKey: string;
}

export interface SelfTestResult {
  ok: boolean;
  message: string;
}

export interface StatusAdapter {
  id: ProviderId;
  displayName: string;
  capabilities: ProviderCapabilities;
  /** True if this adapter is usable in the current build/runtime (e.g. Teams needs a client id). */
  available(): boolean;
  /** Discover and authorize one or more workspaces. May throw with a user-facing message. */
  connect(): Promise<ConnectionInput[]>;
  setStatus(conn: Connection, status: UnifiedStatus): Promise<void>;
  clearStatus(conn: Connection): Promise<void>;
  disconnect(conn: Connection): Promise<void>;
  selfTest(conn: Connection): Promise<SelfTestResult>;
}

/** Thrown by adapters to surface a clear, user-facing reason in the results UI. */
export class AdapterError extends Error {
  constructor(
    message: string,
    readonly userAction?: string,
  ) {
    super(message);
    this.name = 'AdapterError';
  }
}
