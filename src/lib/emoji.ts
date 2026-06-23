/** Minimal shortcode → emoji rendering for the UI. Falls back to the raw value. */
const MAP: Record<string, string> = {
  ':large_yellow_circle:': '🟡',
  ':no_entry:': '⛔',
  ':calendar:': '📅',
  ':car:': '🚗',
  ':dart:': '🎯',
  ':palm_tree:': '🌴',
  ':face_with_thermometer:': '🤒',
  ':house:': '🏠',
  ':coffee:': '☕',
  ':speech_balloon:': '💬',
};

export function renderEmoji(code?: string): string {
  if (!code) return '';
  if (MAP[code]) return MAP[code];
  // Already a unicode emoji (custom presets) or unknown shortcode → show as-is/blank.
  return code.startsWith(':') ? '' : code;
}
