/**
 * Centralized Google Chat DOM selectors — THE one inherently brittle spot.
 *
 * Google's markup is obfuscated and changes; when status sync breaks, fix it HERE.
 * Each entry lists ordered candidates tried top-to-bottom. We prefer stable ARIA
 * roles/labels and visible text over generated class names. Labels are matched
 * case-insensitively as substrings so minor wording changes still resolve.
 *
 * These run inside the page; keep this file dependency-free (it is serialized into
 * the injected function as plain data).
 */
export interface GChatSelectors {
  /** Opens the status/availability menu (the avatar or status pill). */
  statusMenuTriggers: string[];
  /** ARIA labels (substring, lowercase) for the trigger when matched by accessible name. */
  statusMenuTriggerLabels: string[];
  /** Menu item for the available/online state ("Automatic — based on chat activity"). */
  activeLabels: string[];
  /** Menu item for the away state ("Set as away"). */
  awayLabels: string[];
  /** Menu item for Do Not Disturb. */
  dndLabels: string[];
  /** Opens the custom-status editor ("Your status"). */
  customStatusLabels: string[];
  /** The text input for custom status. */
  statusTextInputs: string[];
  /** The button that saves/confirms a custom status. */
  saveLabels: string[];
}

export const GCHAT_SELECTORS: GChatSelectors = {
  statusMenuTriggers: [
    '[role="button"][aria-label*="status" i]',
    '[data-tooltip*="status" i]',
  ],
  // The trigger's accessible name is e.g. "Status: Active, 💭" — match on "status".
  statusMenuTriggerLabels: ['status:', 'status', 'available'],
  // Menu items are role=menuitemradio with these visible names. "Automatic" is the
  // available/online option (avoid plain "active" — it collides with the trigger name).
  activeLabels: ['automatic', 'based on chat activity'],
  awayLabels: ['set as away'],
  dndLabels: ['do not disturb', 'notifications off'],
  customStatusLabels: ['your status', 'custom status', 'set a status', 'set status'],
  statusTextInputs: [
    'input[aria-label*="status" i]',
    'textarea[aria-label*="status" i]',
    'input[placeholder*="status" i]',
    '[contenteditable="true"][aria-label*="status" i]',
    '[role="dialog"] input[type="text"]',
    '[role="dialog"] textarea',
  ],
  saveLabels: ['save', 'done', 'apply'],
};
