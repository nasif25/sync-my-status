/** Typed wrappers around chrome.runtime messaging for the UI. */
import type {
  ApplyStatusResponse,
  ProviderId,
  RuntimeMessage,
  UnifiedStatus,
} from './types';

function send<T>(msg: RuntimeMessage): Promise<T> {
  return chrome.runtime.sendMessage(msg) as Promise<T>;
}

export function applyStatus(status: UnifiedStatus): Promise<ApplyStatusResponse> {
  return send<ApplyStatusResponse>({ type: 'APPLY_STATUS', status });
}

export function setAllOffline(): Promise<ApplyStatusResponse> {
  return send<ApplyStatusResponse>({ type: 'SET_ALL_OFFLINE' });
}

export function connectProvider(provider: ProviderId): Promise<{ added: number; error?: string }> {
  return send({ type: 'CONNECT', provider });
}

export function disconnectConnection(connectionId: string): Promise<{ ok: boolean }> {
  return send({ type: 'DISCONNECT', connectionId });
}

export function selfTest(connectionId: string): Promise<{ ok: boolean; message: string }> {
  return send({ type: 'SELF_TEST', connectionId });
}
