import assert from "node:assert/strict";
import { afterEach, test } from "vitest";
import { applyTheme, isTheme, readTheme, THEME_STORAGE_KEY, toggleTheme } from "./theme.ts";

const originalStorage = globalThis.localStorage;
const originalDocument = globalThis.document;

function stubEnv(): { dataset: Record<string, string | undefined>; meta: { content: string }; store: Map<string, string> } {
  const store = new Map<string, string>();
  const dataset: Record<string, string | undefined> = {};
  const meta = { content: "" };
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
    },
  });
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {
      documentElement: { dataset },
      querySelector: () => ({ setAttribute: (_: string, v: string) => { meta.content = v; } }),
      querySelectorAll: () => [],
    },
  });
  return { dataset, meta, store };
}

afterEach(() => {
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: originalStorage });
  Object.defineProperty(globalThis, "document", { configurable: true, value: originalDocument });
});

test("isTheme accepts dark and light only", () => {
  assert.equal(isTheme("dark"), true);
  assert.equal(isTheme("light"), true);
  assert.equal(isTheme("sepia"), false);
  assert.equal(isTheme(null), false);
});

test("applyTheme and toggleTheme update document dataset, theme-color meta and storage", () => {
  const env = stubEnv();
  assert.equal(readTheme(), "dark");

  applyTheme("light");
  assert.equal(env.dataset["theme"], "light");
  assert.equal(env.store.get(THEME_STORAGE_KEY), "light");
  assert.equal(env.meta.content, "#f3f2ee");
  assert.equal(readTheme(), "light");

  const next = toggleTheme();
  assert.equal(next, "dark");
  assert.equal(env.dataset["theme"], "dark");
  assert.equal(env.store.get(THEME_STORAGE_KEY), "dark");
  assert.equal(env.meta.content, "#121318");
});
