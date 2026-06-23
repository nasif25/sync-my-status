/** PKCE OAuth helpers for the Microsoft Teams adapter (public client, no secret). */

function base64UrlEncode(bytes: ArrayBuffer): string {
  const arr = new Uint8Array(bytes);
  let str = '';
  for (const b of arr) str += String.fromCharCode(b);
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function randomString(length = 64): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes.buffer).slice(0, length);
}

export interface Pkce {
  verifier: string;
  challenge: string;
  state: string;
}

export async function createPkce(): Promise<Pkce> {
  const verifier = randomString(64);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return { verifier, challenge: base64UrlEncode(digest), state: randomString(24) };
}

export function getRedirectUri(): string {
  return chrome.identity.getRedirectURL();
}

/**
 * Launch the interactive auth flow and return the authorization code.
 * Verifies the returned `state` matches to prevent CSRF.
 */
export async function launchAuthCodeFlow(authorizeUrl: string, expectedState: string): Promise<string> {
  const redirect = await chrome.identity.launchWebAuthFlow({
    url: authorizeUrl,
    interactive: true,
  });
  if (!redirect) throw new Error('Sign-in was cancelled.');
  const url = new URL(redirect);
  const params = url.searchParams;
  const err = params.get('error');
  if (err) throw new Error(params.get('error_description') || err);
  if (params.get('state') !== expectedState) throw new Error('OAuth state mismatch.');
  const code = params.get('code');
  if (!code) throw new Error('No authorization code returned.');
  return code;
}

export interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  token_type: string;
}

export async function postToken(tokenUrl: string, params: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.access_token) {
    const msg = json?.error_description || json?.error || `Token request failed (${res.status})`;
    throw new Error(msg);
  }
  return json as TokenResponse;
}
