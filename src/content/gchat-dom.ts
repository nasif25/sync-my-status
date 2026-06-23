/**
 * The function injected into the Google Chat tab (MAIN world) to drive the status UI.
 *
 * It is self-contained (no imports) because chrome.scripting serializes it; selectors
 * and the desired action are passed in as `args`. Returns a structured result the
 * adapter can turn into success / self-test / "Google changed its UI" feedback.
 */
import type { GChatSelectors } from './selectors';

export interface GChatAction {
  dnd: boolean;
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
      document.querySelectorAll<HTMLElement>('[role="button"],[role="menuitem"],button,a,[aria-label]'),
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

  async function run(): Promise<GChatDomResult> {
    const trigger = bySelectors(sel.statusMenuTriggers) || byLabel(sel.statusMenuTriggerLabels);
    if (!trigger) {
      return { ok: false, step: 'open-menu', message: 'Status control not found (Google UI may have changed).' };
    }
    if (action.probeOnly) {
      return { ok: true, step: 'probe', message: 'Status control located.' };
    }

    click(trigger);
    await sleep(500);

    // Toggle DND / availability.
    const toggle = action.dnd ? byLabel(sel.dndOnLabels) : byLabel(sel.dndOffLabels);
    if (toggle) {
      click(toggle);
      await sleep(400);
    }

    // Set custom status text if provided.
    if (action.text) {
      const openCustom = byLabel(sel.customStatusLabels);
      if (openCustom) {
        click(openCustom);
        await sleep(500);
      }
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
          await sleep(300);
        }
      } else {
        return { ok: false, step: 'status-text', message: 'Status text field not found.' };
      }
    }

    return { ok: true, step: 'done', message: 'Google Chat status updated.' };
  }

  return run();
}
