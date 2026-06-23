/**
 * The function injected into the Google Chat tab (MAIN world) to drive the status UI.
 *
 * It is self-contained (no imports) because chrome.scripting serializes it; selectors
 * and the desired action are passed in as `args`. Returns a structured result the
 * adapter can turn into success / self-test / "Google changed its UI" feedback.
 */
import type { GChatSelectors } from './selectors';

export interface GChatAction {
  availability: 'active' | 'away' | 'dnd';
  text: string;
  /** When true, only probe that controls resolve (self-test) without changing anything. */
  probeOnly?: boolean;
}

export interface GChatDomResult {
  ok: boolean;
  step: string;
  message: string;
}

/** Injected page function. Keep everything inline. */
export function gchatApplyInPage(sel: GChatSelectors, action: GChatAction): Promise<GChatDomResult> {
  // ---- inline helpers (no external refs allowed) ----
  const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

  function visible(el: Element): boolean {
    const r = (el as HTMLElement).getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function bySelectors(cands: string[]): HTMLElement | null {
    for (const css of cands) {
      const el = document.querySelector<HTMLElement>(css);
      if (el && visible(el)) return el;
    }
    return null;
  }

  function byLabel(labels: string[]): HTMLElement | null {
    const lowered = labels.map((l) => l.toLowerCase());
    const nodes = Array.from(
      document.querySelectorAll<HTMLElement>(
        '[role="button"],[role="menuitem"],[role="menuitemradio"],[role="menuitemcheckbox"],[role="option"],button,a,[aria-label]',
      ),
    );
    for (const node of nodes) {
      if (!visible(node)) continue;
      const name = (
        node.getAttribute('aria-label') ||
        node.textContent ||
        node.getAttribute('data-tooltip') ||
        ''
      )
        .trim()
        .toLowerCase();
      if (!name) continue;
      if (lowered.some((l) => name.includes(l))) return node;
    }
    return null;
  }

  function click(el: HTMLElement): void {
    el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    el.click();
  }

  // Dismiss any open menu/dialog so we always start from a known-closed state.
  // Without this, reusing a tab whose menu is still open makes click(trigger)
  // toggle it *closed*, and the downstream controls silently aren't found.
  function dismissOverlays(): void {
    for (const key of ['Escape']) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      document.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));
    }
  }

  const findTrigger = (): HTMLElement | null =>
    bySelectors(sel.statusMenuTriggers) || byLabel(sel.statusMenuTriggerLabels);

  async function openMenu(): Promise<boolean> {
    const trigger = findTrigger();
    if (!trigger) return false;
    click(trigger);
    await sleep(500);
    return true;
  }

  async function run(): Promise<GChatDomResult> {
    dismissOverlays();
    await sleep(150);

    if (!findTrigger()) {
      return { ok: false, step: 'open-menu', message: 'Status control not found (Google UI may have changed).' };
    }
    if (action.probeOnly) {
      return { ok: true, step: 'probe', message: 'Status control located.' };
    }

    await openMenu();

    // Track whether we actually performed a change — a silent no-op must be reported
    // as a failure, not a false success.
    let changed = false;

    // Pick the availability menu item (menuitemradio) matching the desired state.
    const availLabels =
      action.availability === 'dnd' ? sel.dndLabels
      : action.availability === 'away' ? sel.awayLabels
      : sel.activeLabels;
    const option = byLabel(availLabels);
    if (option) {
      click(option);
      changed = true;
      await sleep(400);
    }

    // Set custom status text if provided. Selecting an availability option usually
    // closes the menu, so reopen it before reaching for the custom-status editor.
    let textNote = '';
    if (action.text) {
      let openCustom = byLabel(sel.customStatusLabels);
      if (!openCustom) {
        await openMenu();
        openCustom = byLabel(sel.customStatusLabels);
      }
      if (openCustom) {
        click(openCustom);
        await sleep(500);
        const input = bySelectors(sel.statusTextInputs);
        if (input) {
          const field = input as HTMLInputElement | HTMLTextAreaElement;
          field.focus();
          field.value = '';
          field.value = action.text;
          field.dispatchEvent(new Event('input', { bubbles: true }));
          field.dispatchEvent(new Event('change', { bubbles: true }));
          await sleep(200);
          const save = byLabel(sel.saveLabels);
          if (save) {
            click(save);
            changed = true;
            await sleep(300);
          } else {
            textNote = 'could not find the Save button';
          }
        } else {
          textNote = 'could not find the status text field';
        }
      } else {
        textNote = 'could not find the custom-status option';
      }
    }

    dismissOverlays(); // leave the UI closed for the next run

    if (!changed) {
      return {
        ok: false,
        step: 'apply',
        message: 'Opened the status menu but found no option to change (Google UI may have changed).',
      };
    }
    return {
      ok: true,
      step: 'done',
      message: textNote ? `Presence updated; status text skipped (${textNote}).` : 'Google Chat status updated.',
    };
  }

  return run();
}
