/** Minimal in-memory chrome.storage mock so storage-backed modules can be unit-tested. */
import { beforeEach, vi } from 'vitest';

interface Store {
  [k: string]: unknown;
}

function makeArea() {
  let data: Store = {};
  return {
    _reset() {
      data = {};
    },
    get: vi.fn(async (key?: string | string[] | null) => {
      if (key == null) return { ...data };
      const keys = Array.isArray(key) ? key : [key];
      const out: Store = {};
      for (const k of keys) if (k in data) out[k] = data[k];
      return out;
    }),
    set: vi.fn(async (items: Store) => {
      Object.assign(data, items);
    }),
    remove: vi.fn(async (key: string) => {
      delete data[key];
    }),
  };
}

const local = makeArea();
const sync = makeArea();

const chromeMock = {
  storage: {
    local,
    sync,
    onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
  },
};

(globalThis as unknown as { chrome: unknown }).chrome = chromeMock;

beforeEach(() => {
  local._reset();
  sync._reset();
});
