# SyncMyStatus — One-Click Status Sync Across Slack, Teams & Google Chat

## Context

The user works across multiple team-communication tools — **Slack, Microsoft Teams, and Google Chat** — and today must manually update presence/status in each one whenever they sign on, sign off, or step away. Colleagues have it worse: some run *multiple workspaces* per app. The goal is a single place to set status once and have it fan out everywhere, gracefully handling the fact that not everyone uses all three apps and people add/drop projects (workspaces) over time.

**Form factor (decided): a Manifest V3 Chromium browser extension.** This is the only architecture that works cross-OS (Windows/Linux/Mac) with minimal effort *and* can reach Google Chat at all.

**The Google Chat constraint that drives the design:** Google exposes **no public API** to set a user's personal Chat status/presence (confirmed — the Chat API only covers bots/spaces/messages; the feature request has gone unaddressed for years). A browser extension is the one approach that can set Chat status, because it operates *inside the user's already-authenticated web session*. The thing that makes Chat impossible for a server/CLI is exactly what the extension solves for free.

**Decisions captured from the user:**
- **No admin, no shared backend, fully self-contained per install.** There is no org admin and no server the project operates. Each user installs the extension; all auth and tokens live **only in that user's browser**. Installing reveals nothing about which apps anyone else connected — every install is independent and isolated. The only centralized artifact is the published extension itself (and the public OAuth client ID baked into it by the publisher at build time — not a per-user or per-org step).
- **Finalized auth model** (driven by the no-backend constraint):
  - **Teams** → official Microsoft Graph via **PKCE** (public client, no secret, no server). Robust. ✅
  - **Slack** → **session piggyback** (content script reuses the Slack web session you're already logged into; no registration, no secret, no server). ⚠️ more fragile, requires being signed into Slack *in the browser*.
  - **Google Chat** → **session piggyback** (no API exists). ⚠️ requires being signed into Google in the browser.
- UX vision: install → click **Connect** per medium → authorize → use. Connections/workspaces can be added/removed anytime; each is independent and gap-tolerant.
- One-time login per connection is acceptable (Teams PKCE refresh tokens persist; piggyback rides the existing browser session).
- **Partial connection is a hard requirement**: a user may connect any subset of apps, leave others unconnected, and come back later to add/remove them. The app must never assume all three are present.
- Audience: the user + their dev team now (one workspace each currently), with the explicit ambition to **distribute company-wide**. Workspaces will change as projects come and go.
- Google Chat: **functional presence only for now** (available / not available). Emoji not required for Chat (Teams can't do emoji anyway; Slack will).
- **Vacation + Sick statuses required**: in addition to Online/Away/Busy, first-class **Vacation** and **Sick** presets (extended-absence statuses, optionally with an end date) that map sensibly onto each provider. See the Status presets table below.
- **Plan is repo-tracked**: this document lives in the repo as `PLAN.md` under git, so it's trackable and any other AI tool/agent can pick it up and build from it independently.

> **Step 0 on approval (outside plan mode):** `git init` the project, copy this plan to `PLAN.md` at the repo root, and write the README from the "README.md (draft to ship)" section below to `README.md` — both version-controlled so the repo is shareable and portable to other tools.

## Goals

1. Set status once in the extension popup → fan out to all *connected & enabled* targets.
2. Per-target capabilities respected (emoji where supported, presence everywhere).
3. Add/remove/enable/disable individual workspace connections at any time; gaps handled silently.
4. Robust (OAuth refresh, retries, clear per-target result feedback), easy to use, easy to distribute.

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│  Popup UI (React)  — the "one place"                      │
│   Built-in presets + user presets + Custom (text+emoji)   │
│   Per-connection toggles + result chips (✓ / – / ✕)       │
└───────────────┬───────────────────────────────────────────┘
                │ message
┌───────────────▼───────────────────────────────────────────┐
│  Background service worker (MV3) — orchestrator            │
│   • loads connection registry from chrome.storage          │
│   • fans out to each enabled adapter in parallel           │
│   • aggregates {connectionId: ok|skipped|error}            │
│   • token refresh, retry/backoff (no automated triggers)   │
└───┬───────────────┬───────────────────────────────┬───────┘
    │               │                                │
┌───▼────┐    ┌─────▼──────┐                ┌────────▼─────────┐
│ Slack  │    │   Teams    │                │  Google Chat     │
│ adapter│    │  adapter   │                │  adapter         │
│ session│    │ Graph OAuth│                │ managed bg tab + │
│piggyback│   │ PKCE, REST │                │ content script   │
└────────┘    └────────────┘                └──────────────────┘
   (no server anywhere — all auth/tokens live in the user's browser)
```

### Adapter pattern (the core abstraction)

Every provider implements one interface. This is what makes the system generalized and gap-tolerant — adding a 4th tool later (Discord, Zoom, etc.) is just a new adapter.

```ts
interface StatusAdapter {
  id: 'slack' | 'teams' | 'gchat';
  capabilities: {
    presence: boolean;      // online/away/dnd
    statusText: boolean;
    emoji: boolean;         // slack:true, teams:false, gchat:false(for now)
    expiry: boolean;
    multiWorkspace: boolean;
  };
  connect(): Promise<Connection>;            // OAuth or session-bind
  isConnected(c: Connection): Promise<boolean>;
  setStatus(c: Connection, s: UnifiedStatus): Promise<void>;
  clearStatus(c: Connection): Promise<void>;
  disconnect(c: Connection): Promise<void>;
}

interface UnifiedStatus {
  presence: 'online' | 'away' | 'dnd';
  text?: string;
  emoji?: string;       // adapters without emoji capability ignore it
  expiresAt?: number;   // unix seconds
}
```

The orchestrator only speaks `UnifiedStatus`; each adapter **degrades gracefully** — e.g. Teams/Chat drop the emoji, a provider lacking `expiry` ignores it. Capability flags also drive the UI (grey out emoji picker for connections that can't use it).

### Status presets (the high-level intents the user picks)

Presets are user-facing intents that resolve to a `UnifiedStatus` and then map per provider. There are **two kinds**:

1. **Built-in presets** (shipped with the extension): Online, Away, Busy/DND, In a Meeting, Commuting, Focus/Deep Work, Vacation, Sick (full list in the table below). Defined in `lib/presets.ts`, always present, not deletable (the readymade list stays).
2. **User-defined presets** (created in the extension): the user can add their own named presets — pick presence, text, emoji, and optional default duration. These are **persisted in `chrome.storage.local`**, so they survive popup closes, browser restarts, and updates; they live until the user deletes one, removes the extension, or the browser/profile itself is removed. (Optionally mirrored to `chrome.storage.sync` so they follow the user across machines on the same browser profile — a v1.1 toggle.)

The popup shows built-ins first, then the user's custom presets. Both kinds resolve through the same `resolvePreset() → UnifiedStatus` path, so custom presets get the same per-provider capability degradation (emoji dropped for Teams/Chat, etc.) for free.

```ts
type BuiltinPresetId =
  | 'online' | 'away' | 'busy' | 'meeting' | 'commuting' | 'focus'
  | 'vacation' | 'sick';

interface Preset {
  id: string;                 // builtin id, or uuid for custom
  builtin: boolean;           // true => not deletable/renamable
  label: string;              // shown on the button
  presence: 'online' | 'away' | 'dnd';
  text?: string;
  emoji?: string;             // used by Slack; ignored where unsupported
  defaultDurationMins?: number; // optional; resolves to expiresAt at apply time
}
// 'custom' (ad-hoc one-off, not saved) remains available as the free-form expander.
```

Storage shape: `{ presets: Preset[] }` in `chrome.storage.local`, seeded with the built-ins on first run and merged with any user-created entries. Built-ins are re-merged on update (so improvements to defaults reach users) while user presets are preserved untouched. Vacation/Sick remain extended-absence presets with an **optional end date** (sets `expiresAt`).

| Preset          | presence | default text     | emoji (Slack) | Teams availability / activity | expiry            |
|-----------------|----------|------------------|---------------|-------------------------------|-------------------|
| Online          | online   | —                | —             | Available / Available         | —                 |
| Away            | away     | "Away"           | 🟡 `:large_yellow_circle:` | Away / Away      | —                 |
| Busy / DND      | dnd      | "Busy"           | ⛔ `:no_entry:` | DoNotDisturb / DoNotDisturb  | optional          |
| In a Meeting    | dnd      | "In a meeting"   | 📅 `:calendar:` | Busy / InAMeeting            | optional end time |
| Commuting       | away     | "Commuting"      | 🚗 `:car:`     | Away / Away                  | optional          |
| Focus / Deep Work | dnd    | "Focusing"       | 🎯 `:dart:`    | DoNotDisturb / Focusing      | optional          |
| **Vacation**    | away     | "On vacation"    | 🌴 `:palm_tree:` | Away / Away                | optional end date |
| **Sick**        | away     | "Out sick"       | 🤒 `:face_with_thermometer:` | Away / Away    | optional end date |
| Custom          | user-set | user-set         | user-set      | derived from presence         | optional          |

**Per-provider mapping (applies to all presets, built-in and user-defined):**
- **Slack** (full support): status text + emoji + `status_expiration` = end date/time; presence `auto` (online) or `away`.
- **Teams** (no emoji): `setUserPreferredPresence` with the `availability`/`activity` columns above, plus `setStatusMessage` text. *Optional enhancement:* true Out-of-Office for Vacation/Sick via Outlook automatic replies (`mailboxSettings.automaticRepliesSetting`, needs `MailboxSettings.ReadWrite`) — deferred to v1.1.
- **Google Chat** (functional only): DND on (for `dnd`/away intents) or active (for `online`) + custom status text. No emoji for now.

End date/time is **optional** for every preset (Vacation/Sick included) — if omitted, the status stays until changed.

### Connection registry (handles "the gaps" + multi-workspace)

State stored in `chrome.storage.local`, an array of independent connections:

```ts
interface Connection {
  id: string;                 // uuid
  provider: 'slack'|'teams'|'gchat';
  label: string;              // "Acme Slack", "Client-X Teams", "Personal Chat"
  enabled: boolean;           // user can pause a target without disconnecting
  auth: SlackAuth | TeamsAuth | GChatBinding;  // tokens, or account index for gchat
  accountIndex?: number;      // google /u/N/ for multi-account
  skipNext?: boolean;         // exclude from the next fan-out only
  snoozeUntil?: number;       // unix seconds; excluded until then, then auto-clears
  textOverride?: string;      // optional per-workspace status text (advanced/collapsed)
}
```

- **Connect any subset**: registry starts empty; "Add connection" flow lets the user pick a provider and authenticate just that one.
- **Add later / remove**: registry is mutable at any time — directly satisfies "come back later to connect unconnected apps" and "projects added/removed."
- **Fan-out skips** anything not `enabled`, not connected, `skipNext`, or currently within `snoozeUntil`, and reports it as `skipped` (not an error) so gaps are invisible/normal. `skipNext` is cleared after the fan-out; expired `snoozeUntil` is cleared on read.

## Provider details

### Slack (session piggyback — backend-free)
- Auth: **no OAuth, no registration, no secret.** A content script on `app.slack.com` reads the existing logged-in web session (per-team `xoxc-` token from the page's localStorage; the `d` HttpOnly cookie is sent automatically on same-origin requests).
- Set status: same-origin `POST https://<team>.slack.com/api/users.profile.set` with the session token + cookie, body `{"profile":{"status_text","status_emoji","status_expiration"}}`.
- Set presence: `POST .../api/users.setPresence` (`auto`/`away`).
- Clear: empty `status_text` + `status_emoji`.
- Multi-workspace: the Slack web app already holds **all signed-in workspaces**; enumerate them from localStorage → one Connection per workspace, no per-workspace login needed. Add a workspace = sign into it once in Slack web, then it appears to connect.
- Capability: presence + text + emoji + expiry (full — Slack's internal API is the same surface).
- Requirement/caveat: user must be signed into Slack **in the browser** (not only the desktop app). Uses an undocumented token → treated as fragile (centralized, self-tested, like the Chat adapter).

### Microsoft Teams (Microsoft Graph — robust)
- Auth: OAuth **PKCE** via `launchWebAuthFlow` (public/SPA client, no secret, no server), delegated scope `Presence.ReadWrite` + `offline_access` for silent refresh.
- Set presence: `POST /me/presence/setUserPreferredPresence` (`availability` + `activity`, optional duration).
- Set message: `POST /me/presence/setStatusMessage` (text + expiry). **No emoji** — capability flag false.
- Multi-tenant: one Connection per tenant/account.

### Google Chat (no API — managed background tab + content script)
- **Binding, not OAuth**: relies on the user's existing Google web session. "Connect" just records that Chat is in use + which Google account index (`/u/0/`, `/u/1/`...) for multi-account.
- **Mechanism**: on status change, background worker opens `https://mail.google.com/chat/u/<N>/` (or `chat.google.com`) in a **non-active background tab**, injects a content script that drives the real status UI, then closes the tab. Cookies make it auto-logged-in; **no manual tab-keeping**.
- **Scope for v1 (per user)**: functional presence only — toggle **Do Not Disturb** (= not available) and set a **custom status text** (e.g. "Away" / "Available"); emoji deferred.
- **Resilience**: locate controls by stable ARIA roles/labels with fallbacks; ship a built-in "self-test" that verifies the selectors still work and surfaces a clear warning if Google changed the UI. Selector set kept in one config module so a UI break is a one-line fix, not a rewrite. (A future hardening option — replaying the internal mutate request instead of clicking — is noted but not in v1.)
- Honest limitation surfaced in UI: Chat sync requires being signed into Google in this browser profile.

## UI / UX

- **Popup**: big preset buttons (Online · Away · Busy/DND · Vacation · Sick), a "Custom" expander (text + emoji picker + optional duration), and a list of connections with per-row enable toggle + last-result chip. Vacation/Sick offer an optional end-date picker (→ `expiresAt`). One click = fan-out.
- **Options page**: manage connections (add/remove/relabel/reorder); **manage custom presets** (create/edit/delete/reorder — label, presence, text, emoji, default duration); per-connection capability hints; Google self-test button; general preferences (e.g. confirm-before-fan-out, token-at-rest encryption toggle). No automated-status settings. Built-in presets are shown but locked (can't delete/rename).
- **Custom preset creation**: also reachable as a quick "＋ New preset" affordance in the popup; saving writes to `chrome.storage.local` and the button appears immediately.
- **No automated sign-on/off** (explicitly out of scope — abuse/accuracy risk): the extension never changes your status on its own. No idle/lock auto-away, no scheduled flips. Every status change is an explicit user action. (A *manual* one-click "Set all offline" button is fine since the user presses it; revisit automation only if asked later.)
- **Per-connection snooze / skip** (lightweight): each connection row has a small "skip" control:
  - *Skip next update* — exclude this connection from the very next fan-out only.
  - *Snooze until* — exclude it until a chosen time (e.g. "1h", "until tomorrow"). A snoozed/disabled connection shows as `skipped` in results, never an error. Snooze state persists in `chrome.storage.local` and auto-expires.
  This covers "don't update this workspace for a status / for a period" without extra screens — it's just two menu items on the existing row.
- **Per-connection overrides** (only if it stays simple): an optional, collapsed "advanced" field per connection to override the *status text* for that workspace (e.g. client-facing wording). Kept behind a disclosure so the default UI stays uncluttered; if it risks bloat during build, defer to v1.1.
- Empty-state onboarding: "Connect your first app" — never assumes all three.

## Tech stack & repo layout

- **Build**: Vite + `@crxjs/vite-plugin`, TypeScript, React for popup/options.
- **Cross-browser**: target MV3; `webextension-polyfill` so the same code runs on Chrome/Edge/Brave/Arc/Opera and (with a manifest tweak) Firefox.
- **Storage**: `chrome.storage.local` (+ optional `sync` for non-secret prefs).
- **Tokens**: stored in `chrome.storage.local` (extension-sandboxed). See the Security section for the full threat model.

```
sync-my-status/
  manifest.config.ts
  src/
    background/        # service worker orchestrator, token refresh, fan-out
    adapters/          # slack.ts, teams.ts, gchat.ts, types.ts (StatusAdapter)
    content/           # gchat-content.ts (DOM automation + selectors.ts)
    popup/             # React popup
    options/           # React options/connection manager
    lib/               # storage.ts, registry.ts, oauth.ts, unified-status.ts,
                       #   presets.ts (built-ins + resolvePreset), preset-store.ts (custom CRUD)
  tests/
```

## Distribution (team → company-wide)

- **OAuth app registration (one-time, by the publisher at build time)**: only **one Azure AD app** (SPA type, delegated `Presence.ReadWrite`), public client ID baked into the extension. **No Slack or Google registration** — both use session piggyback. Colleagues never register anything; they just click "Connect." (Public client ID is safe to ship; register the `https://<id>.chromiumapp.org/` redirect.)
- **Publish**: Chrome Web Store (covers Chrome/Edge/Brave/Arc/Opera) + Firefox AMO. For company-internal rollout, can also distribute as an unlisted/enterprise-policy extension.
- **Maintainability**: single small codebase, adapter isolation, selectors centralized, no backend to operate (everything client-side in the user's browser).

## Security & privacy (threat model)

**Your mental model is correct.** Storing tokens in `chrome.storage.local` is the same trust posture as being logged into Gmail in your browser: the secret (there, a session cookie; here, an OAuth token) lives in the browser profile, sandboxed so that *web pages and other extensions cannot read it*. `chrome.storage.local` is private to this extension's ID — no website, no other extension, and no other origin can access it.

**Privilege model (honest, per provider):**
- **Teams/Graph** — scoped OAuth: `Presence.ReadWrite` only. Worst-case leak = "change my presence," nothing else. Tiny surface. ✅
- **Slack** — piggyback reuses your **existing web session token** (`xoxc` + `d` cookie). This is the *same* credential the Slack tab already holds — we don't create new access — but it is a *full-session* credential, so the theoretical blast radius is larger than a scoped token. Crucially: **it never leaves your browser** (no server, no network egress beyond Slack's own API), so it's no more exposed than simply having Slack open in a tab. We only ever call `users.profile.set`/`setPresence` with it.
- **Google Chat** — no token at all; rides the existing Google session via a content script scoped to `chat.google.com`/`mail.google.com`.

So the only credential with broad scope (Slack's session token) is one your browser already stores for the open Slack tab; we add no new exposure and never transmit it anywhere but Slack.

**Realistic risks and mitigations:**
| Risk | Mitigation |
|---|---|
| Token theft by **other extensions / websites** | Not possible — `storage.local` is per-extension-ID sandboxed; no host page access. |
| **XSS in our own popup/options** leaking a token | React auto-escapes; **never** use `innerHTML`/`dangerouslySetInnerHTML` with non-static data; strict MV3 **Content Security Policy** (no remote scripts, no `eval`, no inline handlers). |
| **Malicious/compromised dependency** (supply chain) | Minimal deps; pin versions + lockfile; `npm audit` in CI; no runtime-fetched code (MV3 forbids remote code anyway). |
| **Device compromise / malware** | Out of our control (same as Gmail cookies); mitigated by short-lived access tokens + revocable refresh tokens. Optional: encrypt tokens at rest with WebCrypto using a key derived per-install. |
| **Over-broad host permissions** | Request the *narrowest* host permissions (only Slack/Graph API hosts + Google Chat hosts); no `<all_urls>`. |
| **OAuth redirect/token interception** | Use `identity.launchWebAuthFlow` with the browser-provided `https://<id>.chromiumapp.org/` redirect; **PKCE** on the auth code exchange; `state` param to prevent CSRF. |
| **Injection (SQLi etc.)** | **N/A** — there is no server and no SQL database; all state is local JSON in `storage.local`. The only injection-adjacent class is DOM/XSS, covered above. The Google content script reads/writes only the status UI and never `eval`s page-supplied data. |

**Privacy:** no analytics, no backend, no data leaves the browser except the direct API calls to Slack/Microsoft/Google that you authorized. Document this plainly for the company-wide rollout. Recommend a brief internal security review before broad distribution (token-at-rest decision, scope sign-off, store listing).

## Build milestones

1. **Scaffold** — Vite+CRXJS+TS+React MV3 skeleton, manifest, storage/registry/`StatusAdapter` types, empty popup + options. Loads unpacked.
2. **Slack adapter** — session-piggyback content script (read `xoxc` per team, set/clear status + presence), multi-workspace enumeration, one connection end-to-end. (Highest-value; backend-free.)
3. **Connection registry + presets + fan-out + UI** — add/remove/enable connections; built-in presets seeded + user-defined preset CRUD persisted in `chrome.storage.local`; popup preset buttons; per-target result chips; graceful skips.
4. **Teams adapter** — Graph OAuth, presence + status message, capability degradation (no emoji).
5. **Google Chat adapter** — managed background tab + content-script DOM automation for DND + custom text, multi-account index, self-test.
6. **Polish** — token refresh/retry/backoff, per-connection snooze/skip, manual "Set all offline" button, onboarding empty states, error surfacing. (No automated triggers.)
7. **Packaging** — cross-browser build, store assets, OAuth app setup docs for company rollout.

## Verification

- **Per adapter, manual end-to-end**: connect a real workspace, set each preset, confirm the status/presence actually changes in the native app (Slack desktop, Teams, Chat), confirm expiry and clear work.
- **Gap handling**: connect only 1 of 3 providers → fan-out succeeds, others show `skipped`, no errors. Add a 2nd connection later → appears and works. Disable one → excluded from fan-out.
- **Presets incl. Vacation/Sick**: each preset sets the expected presence + text everywhere; Vacation/Sick with an end date set `status_expiration` on Slack and auto-clear; emoji appears on Slack only.
- **Custom presets persist**: create a custom preset → it appears in popup; close popup / restart browser → it's still there; applying it fans out correctly; deleting it removes the button. Built-ins cannot be deleted. Reinstalling the extension clears custom presets (expected); a browser-profile sync (if enabled) restores them.
- **Multi-workspace**: add two Slack workspaces → both update independently.
- **Google self-test**: run the selector self-test; simulate a broken selector to confirm the warning surfaces instead of silently failing.
- **Token refresh**: expire/invalidate an access token → confirm silent refresh; revoke → confirm clear re-auth prompt.
- **Cross-browser smoke**: load unpacked on Chrome + Edge + Firefox; verify Teams PKCE redirect, Slack/Chat session piggyback, and a status set on each.
- **Automated**: unit tests for preset→`UnifiedStatus` resolution (incl. Vacation/Sick end-date → `expiresAt`) + each adapter's capability degradation (emoji dropped for Teams/Chat, expiry honored only where supported); registry add/remove/enable logic; **preset store** CRUD + built-in/custom merge-on-update (built-ins refreshed, custom preserved).

## Implementation reference (no-guesswork appendix)

> Everything a builder needs to implement without inventing details. Exact endpoints, payloads, scopes, and manifest. The only value to fill in is the **Azure AD client ID** the publisher registers (Slack and Google need nothing — session piggyback).

### manifest.json (MV3, key fields)
```jsonc
{
  "manifest_version": 3,
  "name": "SyncMyStatus",
  "version": "0.1.0",
  "action": { "default_popup": "popup.html" },
  "options_page": "options.html",
  "background": { "service_worker": "background.js", "type": "module" },
  "permissions": ["storage", "identity", "tabs", "scripting", "alarms"],
  "host_permissions": [
    "https://*.slack.com/*",
    "https://graph.microsoft.com/*",
    "https://login.microsoftonline.com/*",
    "https://chat.google.com/*",
    "https://mail.google.com/*"
  ],
  "content_security_policy": {
    "extension_pages": "script-src 'self'; object-src 'self'"
  }
}
// Google Chat content script is injected programmatically via chrome.scripting
// (not a static content_scripts block) so it only runs on demand in the managed tab.
// Firefox build: add "browser_specific_settings.gecko.id" + use webextension-polyfill.
```

### OAuth (via `identity.launchWebAuthFlow`)
Redirect URI = `chrome.identity.getRedirectURL()` → `https://<extension-id>.chromiumapp.org/`. Register this exact URI in each provider app.

**Microsoft / Teams — public client + PKCE (no secret, no backend) ✅**
- Authorize: `GET https://login.microsoftonline.com/common/oauth2/v2.0/authorize`
  params: `client_id`, `response_type=code`, `redirect_uri`, `response_mode=query`,
  `scope=Presence.ReadWrite offline_access`, `state=<random>`,
  `code_challenge=<S256>`, `code_challenge_method=S256`
- Token exchange: `POST https://login.microsoftonline.com/common/oauth2/v2.0/token`
  (form-encoded) `grant_type=authorization_code`, `code`, `redirect_uri`, `client_id`, `code_verifier`
  → returns `access_token`, `refresh_token`, `expires_in`.
- Refresh: same endpoint, `grant_type=refresh_token`, `refresh_token`, `client_id`, `scope`.
- Azure app registration: type **SPA** (enables PKCE without secret), delegated permission `Presence.ReadWrite` (+ `offline_access`).

**Slack — session piggyback (no OAuth, no secret, no server) ✅ DECIDED**
- No `launchWebAuthFlow`. Inject a content script into `app.slack.com` (and team subdomains) via `chrome.scripting`.
- Read per-team session token: parse `localStorage["localConfig_v2"]` → `teams[<teamId>].token` (prefix `xoxc-`). Enumerate all signed-in teams for multi-workspace.
- Set status (same-origin fetch from the content script so the HttpOnly `d` cookie is sent automatically):
  `POST https://<teamDomain>.slack.com/api/users.profile.set`, body form field `token=<xoxc>` + `profile={"status_text":"...","status_emoji":":palm_tree:","status_expiration":<unix>}`.
- Set presence: `POST https://<teamDomain>.slack.com/api/users.setPresence` `token=<xoxc>&presence=away|auto`.
- Returns `{ok:true|false}`; on `not_authed`/`invalid_auth` → prompt "sign into Slack in your browser".
- Why this and not OAuth: OAuth token exchange needs `client_secret` (Slack has no PKCE), which can't live in an extension and would require a hosted proxy — excluded by the no-backend constraint. Piggyback keeps Slack fully in-browser and isolated.

### Provider API calls
**Slack** — transport is the piggyback form-field token + auto-sent `d` cookie on the **team subdomain** (NOT a Bearer header, NOT `slack.com`); see the piggyback section above. Payloads:
- Set status: `users.profile.set` with `profile={"status_text":"On vacation","status_emoji":":palm_tree:","status_expiration":1719859200}`
- Set presence: `users.setPresence` with `presence=away|auto`. (Slack's presence API only supports `auto`/`away`; a `dnd` intent maps to `away` + the DND emoji/text, or optionally `dnd.setSnooze` for true Do-Not-Disturb — v1.1.)
- Clear: `users.profile.set` with `status_text=""`, `status_emoji=""`
- All return `{ok:true}` or `{ok:false,error:"..."}` — check `ok`.

**Teams (Microsoft Graph v1.0)** — `Authorization: Bearer <access_token>`, `Content-Type: application/json`
- Presence: `POST https://graph.microsoft.com/v1.0/me/presence/setUserPreferredPresence`
  `{"availability":"Busy","activity":"InAMeeting","expirationDuration":"PT1H"}` (ISO-8601 duration; omit for no expiry)
- Status message: `POST https://graph.microsoft.com/v1.0/me/presence/setStatusMessage`
  `{"statusMessage":{"message":{"content":"On vacation","contentType":"text"},"expiryDateTime":{"dateTime":"2026-07-01T17:00:00","timeZone":"UTC"}}}`
- Clear presence: `POST https://graph.microsoft.com/v1.0/me/presence/clearUserPreferredPresence`
- Valid `availability`: `Available|Busy|DoNotDisturb|BeRightBack|Away|Offline`. (`OutOfOffice` is **not** settable here — needs the Outlook automatic-replies enhancement, v1.1.)

**Google Chat (content script in managed background tab)**
- Open `https://mail.google.com/chat/u/<accountIndex>/` (fallback `https://chat.google.com/u/<accountIndex>/`) as a non-active tab; cookies auto-authenticate.
- Action sequence v1: open the avatar/status menu → toggle **Do Not Disturb** to reflect away/dnd intents (off = active) → open custom-status field → set text → confirm. Then close the tab.
- **Selectors are captured at build time from the live DOM** and centralized in `content/selectors.ts`, located by ARIA role/label with text fallbacks. The self-test verifies each selector resolves and reports a clear "Google changed its UI" warning otherwise. (This is the one inherently brittle area; isolated to one file.)

### Background scheduling
- `chrome.alarms` drives: token pre-expiry refresh, `snoozeUntil` auto-clear, and optional status-expiry cleanup. No timers in the (ephemeral) service worker.

### Storage keys (`chrome.storage.local`)
- `connections: Connection[]`, `presets: Preset[]`, `lastStatus: UnifiedStatus`, `settings: {...}`.
- Optional `chrome.storage.sync`: `presets` mirror + non-secret prefs (never tokens).

## README.md (draft to ship)

> Write this verbatim to `README.md` at repo root in Step 0. Kept intentionally short — the app's UI carries the rest.

```markdown
# SyncMyStatus

Set your status once, everywhere. SyncMyStatus is a browser extension that updates your
presence/status across **Slack**, **Microsoft Teams**, and **Google Chat** from a single click —
including multiple workspaces, with sensible handling when you don't use all three.

## Why
Signing on/off or stepping away means updating each app by hand. This does it in one place.

## Install
1. Install from the Chrome Web Store / Firefox Add-ons *(link TBD)*, or load unpacked:
   `npm install && npm run build`, then load the `dist/` folder via your browser's
   "Load unpacked extension" (Developer mode).
2. Click the toolbar icon → **Connect** the apps you use. Connect any subset; add or remove
   more anytime.

## Connecting each app
- **Microsoft Teams** — click Connect, sign in once via the Microsoft popup. Done.
- **Slack** — make sure you're signed into Slack **in this browser** (not only the desktop app),
  then click Connect. All your signed-in workspaces are detected automatically.
- **Google Chat** — make sure you're signed into Google in this browser, then click Connect.

## Using it
- Pick a status: **Online, Away, Busy, In a Meeting, Commuting, Focus, Vacation, Sick**, or a
  **Custom** one (text + emoji where supported). Vacation/Sick can take an optional end date.
- Create your **own presets** — they're saved in your browser until you delete them.
- **Snooze or skip** any single workspace for one update or a set period.
- Emoji shows on Slack; Teams and Google Chat get text/presence (Teams has no custom emoji).

## Privacy & security
- **No servers, no accounts, no tracking.** Everything runs in your browser; nothing is sent
  anywhere except directly to Slack/Microsoft/Google when you set a status.
- Tokens are stored in the browser's extension-sandboxed storage (only this extension can read
  them). Teams uses a narrowly-scoped permission (presence only). Slack/Google reuse the session
  you're already signed into — the same credential your open tab already holds.
- Each install is independent; it knows nothing about anyone else's setup.

## Good to know (limitations)
- Slack and Google Chat work by riding your existing logged-in session, so you must be signed into
  them **in the browser**. If a vendor changes their web app, those two may need an extension update
  (Teams uses the official API and is unaffected).
- Google Chat sets availability + status text only (no custom emoji yet).

## Develop
- Stack: TypeScript + React + Vite (`@crxjs/vite-plugin`), MV3. `npm run dev` for HMR,
  `npm run build` to package, `npm test` for unit tests.
- Architecture and full implementation details: see `PLAN.md`.
```

## Open risks / notes

- **Google Chat DOM fragility** is the main maintenance risk; mitigated by centralized selectors + self-test, with internal-request-replay as a future hardening path.
- **Chat needs an active Google login** in the browser profile; documented as a known constraint.
- **Token storage** for company-wide use should be covered in a brief security review before broad rollout (see Security section).
- **Slack + Google Chat are session-piggyback** → both require the user to be signed into those services **in the browser**, and both use undocumented surfaces that can break on vendor changes. Mitigation: centralized selectors/token-parsing + self-test + clear "sign in / we need an update" messaging. Teams (PKCE) is the robust, documented path.
- **Slack desktop-only users**: piggyback won't find a session if they never open Slack in the browser — surface this clearly at Connect time.
- Installed **Google Chat PWA/dock app is not reachable** by the extension — the extension manages its own background tab instead.
