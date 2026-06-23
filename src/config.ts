/**
 * Build-time configuration.
 *
 * The ONLY value a publisher must fill in is the Azure AD client ID used for the
 * Microsoft Teams PKCE flow. Slack and Google Chat use session piggyback and need
 * no registration. The client ID is a *public* identifier — safe to ship.
 *
 * To create it: Azure Portal → App registrations → New registration →
 *   - Supported account types: "Accounts in any org directory and personal Microsoft accounts"
 *   - Platform: Single-page application (SPA)  → Redirect URI: the value printed by
 *     chrome.identity.getRedirectURL()  (https://<extension-id>.chromiumapp.org/)
 *   - API permissions (delegated): Presence.ReadWrite, offline_access
 */
export const TEAMS_CLIENT_ID = '__FILL_ME_AZURE_CLIENT_ID__';

/** Microsoft identity platform endpoints (common = work/school + personal accounts). */
export const MS_AUTHORITY = 'https://login.microsoftonline.com/common/oauth2/v2.0';
export const MS_SCOPES = 'Presence.ReadWrite offline_access openid profile';

export const GRAPH_BASE = 'https://graph.microsoft.com/v1.0';

/** Is the Teams adapter usable in this build? (Becomes false if the ID wasn't set.) */
export const TEAMS_CONFIGURED = !TEAMS_CLIENT_ID.startsWith('__FILL_ME');
