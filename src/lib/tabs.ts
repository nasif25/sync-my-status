/**
 * Helpers for the session-piggyback adapters (Slack, Google Chat).
 *
 * Pattern: find an existing tab on the target origin, or open a non-active background
 * tab, run an injected function in it, then close the tab if we opened it. This lets
 * the extension act inside the user's already-authenticated web session without keeping
 * a tab open manually.
 */

export async function findTab(urlPattern: string): Promise<chrome.tabs.Tab | undefined> {
  const tabs = await chrome.tabs.query({ url: urlPattern });
  return tabs.find((t) => t.id != null);
}

/** Wait until a tab finishes loading (status === 'complete'). */
export function waitForComplete(tabId: number, timeoutMs = 20000): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(listener);
      reject(new Error('Timed out loading tab'));
    }, timeoutMs);
    const listener = (id: number, info: chrome.tabs.TabChangeInfo) => {
      if (id === tabId && info.status === 'complete') {
        clearTimeout(timer);
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }
    };
    chrome.tabs.onUpdated.addListener(listener);
  });
}

export interface RunInTabOptions {
  /** A URL to open if no matching tab exists. */
  openUrl: string;
  /** chrome.tabs.query match pattern for reusing an existing tab. */
  matchPattern: string;
}

/**
 * Run `func(args)` inside a tab on the target origin. Reuses an open tab when possible;
 * otherwise opens a hidden background tab and closes it afterwards.
 */
export async function runInTab<A extends unknown[], R>(
  opts: RunInTabOptions,
  func: (...args: A) => R,
  args: A,
): Promise<R> {
  let tab = await findTab(opts.matchPattern);
  let opened = false;
  if (!tab?.id) {
    tab = await chrome.tabs.create({ url: opts.openUrl, active: false });
    opened = true;
    if (tab.id != null) await waitForComplete(tab.id);
    // Give SPA shells a beat to hydrate localStorage / render controls.
    await delay(1500);
  }
  if (tab?.id == null) throw new Error('Could not open a tab for ' + opts.openUrl);
  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: 'MAIN',
      func: func as (...a: unknown[]) => unknown,
      args,
    });
    return result?.result as R;
  } finally {
    if (opened && tab.id != null) {
      try {
        await chrome.tabs.remove(tab.id);
      } catch {
        /* tab may already be gone */
      }
    }
  }
}

export function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
