import { defineManifest } from '@crxjs/vite-plugin';
import pkg from './package.json';

// MV3 manifest. Google Chat + Slack content scripts are injected programmatically
// via chrome.scripting (see background) so they only run on demand — not declared here.
export default defineManifest({
  manifest_version: 3,
  name: 'SyncMyStatus',
  version: pkg.version,
  description: pkg.description,
  action: {
    default_popup: 'src/popup/index.html',
    default_title: 'SyncMyStatus',
  },
  options_page: 'src/options/index.html',
  background: {
    service_worker: 'src/background/index.ts',
    type: 'module',
  },
  permissions: ['storage', 'identity', 'tabs', 'scripting', 'alarms', 'webRequest'],
  host_permissions: [
    'https://*.slack.com/*',
    'https://teams.microsoft.com/*',
    'https://teams.microsoft.com.mcas.ms/*',
    'https://presence.teams.microsoft.com/*',
    'https://*.presence.teams.microsoft.com/*',
    'https://chat.google.com/*',
    'https://mail.google.com/*',
  ],
  content_security_policy: {
    extension_pages: "script-src 'self'; object-src 'self'",
  },
});
