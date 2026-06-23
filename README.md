# SyncMyStatus

Set your status once, everywhere. SyncMyStatus is a browser extension that updates your
presence/status across **Slack**, **Microsoft Teams**, and **Google Chat** from a single click —
including multiple workspaces, with sensible handling when you don't use all three.

## Why

Signing on/off or stepping away means updating each app by hand. This does it in one place.

## Install

> Once published, you'll install from the Chrome Web Store / Firefox Add-ons *(links TBD)*.
> Until then, build it once and load it unpacked — steps below.

### 1. Build it (one time)

Requires [Node.js](https://nodejs.org) 20+.

```bash
git clone <repo-url> sync-my-status
cd sync-my-status
npm install
npm run build      # outputs the loadable extension into ./dist
```

> Using Microsoft Teams? Set your Azure client ID **before** `npm run build` — see
> [Setup (Microsoft Teams only)](#setup-microsoft-teams-only). Slack and Google Chat need no setup.

### 2. Load it into your browser

**Chrome / Edge / Brave / Arc / Opera**
1. Open `chrome://extensions` (Edge: `edge://extensions`).
2. Turn on **Developer mode** (top-right).
3. Click **Load unpacked** and select the `dist/` folder.
4. Pin the SyncMyStatus icon to your toolbar.

**Firefox**
1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…** and pick any file inside `dist/` (e.g. `manifest.json`).
   *(Temporary add-ons are removed when Firefox restarts; reload after restarting.)*

### 3. Connect your apps

Click the toolbar icon → **Connect** the apps you use. Connect any subset; add or remove
more anytime. See [Connecting each app](#connecting-each-app) for the per-app sign-in notes.

> **Updating later:** after `git pull` + `npm run build`, click the ↻ refresh icon on the
> extension card in `chrome://extensions` to load the new build.

## Connecting each app

- **Microsoft Teams** — click Connect, sign in once via the Microsoft popup. Done.
  *(Requires a one-time Azure AD client ID baked in at build time — see [Setup (Microsoft Teams only)](#setup-microsoft-teams-only).)*
- **Slack** — make sure you're signed into Slack **in this browser** (not only the desktop app),
  then click Connect. All your signed-in workspaces are detected automatically.
- **Google Chat** — make sure you're signed into Google in this browser, then click Connect.

## Using it

- Pick a status: **Online, Away, Busy, In a Meeting, Commuting, Focus, Vacation, Sick**, or a
  **Custom** one (text + emoji where supported). Any status can take an optional end time.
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

## Setup (Microsoft Teams only)

**Slack and Google Chat need zero setup** — they use your existing browser session. You can skip
this entire section and still use the extension for those two. Teams is the only one that needs a
one-time **Azure AD client ID** (a public value, safe to ship), because it uses Microsoft's
official API.

There's a small ordering catch: the Azure app needs your extension's **redirect URI**, which
depends on the extension ID — and you only know the ID after loading the extension. So:

1. **Load the extension first** (see [Install](#install)) so it gets an ID. On `chrome://extensions`,
   copy the extension's **ID**. Your redirect URI is:
   `https://<extension-id>.chromiumapp.org/`
   *(Tip: keep the ID stable across reloads by adding a `"key"` to the manifest —
   see [Chrome docs on extension keys](https://developer.chrome.com/docs/extensions/reference/manifest/key).
   Otherwise the unpacked ID can change and you'll need to update the Azure redirect URI again.)*
2. **Register the Azure app** — Azure Portal → *App registrations* → *New registration*:
   - **Supported account types:** *Accounts in any organizational directory and personal Microsoft accounts*
   - **Platform:** *Single-page application (SPA)* → **Redirect URI:** the value from step 1
   - **API permissions (delegated):** `Presence.ReadWrite`, `offline_access`
3. **Copy the Application (client) ID** from the Azure app's Overview page into
   [`src/config.ts`](src/config.ts) → `TEAMS_CLIENT_ID`.
4. **Rebuild and reload:** `npm run build`, then click ↻ on the extension card.

Without a client ID, Teams is simply disabled (the Options page says so) and Slack + Google Chat
work normally.

## Develop

- Stack: TypeScript + React + Vite (`@crxjs/vite-plugin`), Manifest V3.
- `npm run dev` — HMR dev build · `npm run build` — production bundle to `dist/` · `npm test` — unit tests.
- Architecture and full implementation detail: see [`PLAN.md`](PLAN.md).

## License

MIT
