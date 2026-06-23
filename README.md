# SwitchStatus

Set your status once, everywhere. SwitchStatus is a browser extension that updates your
presence/status across **Slack**, **Microsoft Teams**, and **Google Chat** from a single click —
including multiple workspaces, with sensible handling when you don't use all three.

## Why

Signing on/off or stepping away means updating each app by hand. This does it in one place.

## Install

1. Install from the Chrome Web Store / Firefox Add-ons *(link TBD)*, or load unpacked:
   `npm install && npm run build`, then load the `dist/` folder via your browser's
   **Load unpacked extension** (Developer mode).
2. Click the toolbar icon → **Connect** the apps you use. Connect any subset; add or remove
   more anytime.

## Connecting each app

- **Microsoft Teams** — click Connect, sign in once via the Microsoft popup. Done.
  *(Requires a one-time Azure AD client ID baked in at build time — see [Configuration](#configuration).)*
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

## Configuration

The only build-time value is the **Azure AD client ID** for Teams (Slack & Google need nothing).
Set it in [`src/config.ts`](src/config.ts). Create the app in Azure Portal → App registrations:

- Account types: *Accounts in any org directory and personal Microsoft accounts*
- Platform: **Single-page application (SPA)**, redirect URI = the value from
  `chrome.identity.getRedirectURL()` (`https://<extension-id>.chromiumapp.org/`)
- Delegated API permissions: `Presence.ReadWrite`, `offline_access`

Without it, Teams is disabled and the extension still works for Slack + Google Chat.

## Develop

- Stack: TypeScript + React + Vite (`@crxjs/vite-plugin`), Manifest V3.
- `npm run dev` — HMR dev build · `npm run build` — production bundle to `dist/` · `npm test` — unit tests.
- Architecture and full implementation detail: see [`PLAN.md`](PLAN.md).

## License

MIT
