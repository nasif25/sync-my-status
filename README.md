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

Click the toolbar icon → **Options** → **Connect** the apps you use. Make sure you're already
signed into each app in this browser first. See [Connecting each app](#connecting-each-app).

> **Updating later:** after `git pull` + `npm run build`, click the ↻ refresh icon on the
> extension card in `chrome://extensions` to load the new build.

## Connecting each app

All three providers work the same way — no accounts, no app registrations, no setup beyond
being signed in:

- **Slack** — sign into Slack in this browser (`app.slack.com`), then click Connect. All your
  signed-in workspaces are detected automatically.
- **Microsoft Teams** — sign into Teams in this browser (`teams.microsoft.com`), then click
  Connect. The extension reads your existing session — no Microsoft account popup, no Azure setup.
- **Google Chat** — sign into Google in this browser, then click Connect.

## Using it

- Pick a status: **Online, Away, Busy, In a Meeting, Commuting, Focus, Vacation, Sick**, or a
  **Custom** one (text + emoji where supported). Any status can take an optional end time.
- Create your **own presets** — they're saved in your browser until you delete them.
- **Snooze or skip** any single workspace for one update or a set period.
- Emoji shows on Slack; Teams and Google Chat get text/presence (Teams has no custom emoji).

## Privacy & security

- **No servers, no accounts, no tracking.** Everything runs in your browser; nothing is sent
  anywhere except directly to Slack/Microsoft/Google when you set a status.
- All three providers use session piggyback — the extension reads the auth token your already
  open browser tab holds and uses it directly. No credentials are created or stored by this
  extension; removing the connection removes the reference entirely.
- Each install is independent; it knows nothing about anyone else's setup.

## Good to know (limitations)

- All three providers work by riding your existing logged-in browser session, so you must be
  signed into them **in the browser** (not only their desktop apps).
- If a vendor changes their web app's internal token storage, that provider may need an extension
  update to keep working. Failures show a clear message pointing you to the right fix.
- Google Chat sets availability + status text only (no custom emoji yet).

## Develop

- Stack: TypeScript + React + Vite (`@crxjs/vite-plugin`), Manifest V3.
- `npm run dev` — HMR dev build · `npm run build` — production bundle to `dist/` · `npm test` — unit tests.
- Architecture and full implementation detail: see [`PLAN.md`](PLAN.md).

## License

GPL-3.0
