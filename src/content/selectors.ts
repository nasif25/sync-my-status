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
  /** Menu item that toggles Do Not Disturb on. */
  dndOnLabels: string[];
  /** Menu item / control that returns to active/available (DND off). */
  dndOffLabels: string[];
  /** Opens the custom-status editor. */
  customStatusLabels: string[];
  /** The text input for custom status. */
  statusTextInputs: string[];
  /** The button that saves/confirms a custom status. */
  saveLabels: string[];
}

export const GCHAT_SELECTORS: GChatSelectors = {
  statusMenuTriggers: [
    'header [role="button"][aria-label*="status" i]',
    'header [role="button"][aria-label*="available" i]',
    '[data-tooltip*="status" i]',
  ],
  statusMenuTriggerLabels: ['status', 'available', 'set your status', 'active'],
  dndOnLabels: ['do not disturb', 'notifications off', 'set as away'],
  dndOffLabels: ['active', 'available', 'turn off do not disturb', 'clear'],
  customStatusLabels: ['custom status', 'set a status', 'add a status', 'set status'],
  statusTextInputs: [
    'input[aria-label*="status" i]',
    'textarea[aria-label*="status" i]',
    'input[placeholder*="status" i]',
  ],
  saveLabels: ['save', 'done', 'apply'],
};
