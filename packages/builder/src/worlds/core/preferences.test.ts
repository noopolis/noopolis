import assert from "node:assert/strict";
import { test, type TestContext } from "vitest";
import {
  DEFAULT_PREFERENCES,
  effectiveCameraTransition,
  onPreferencesChange,
  PREFERENCES_STORAGE_KEY,
  readPreferences,
  resetPreferences,
  setPreferenceStorage,
  updatePreferences,
  type PreferenceStorage,
} from "./preferences.ts";

function installMemoryStorage(t: TestContext): Map<string, string> {
  const data = new Map<string, string>();
  const storage: PreferenceStorage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value); },
    removeItem: (key) => { data.delete(key); },
  };
  setPreferenceStorage(storage);
  t.onTestFinished(() => setPreferenceStorage(null));
  return data;
}

test("defaults to fly normally, cut under reduced motion, and minimap visible", (t) => {
  installMemoryStorage(t);
  const prefs = readPreferences();
  assert.deepEqual(prefs, DEFAULT_PREFERENCES);
  assert.equal(effectiveCameraTransition(prefs, false), "fly");
  assert.equal(effectiveCameraTransition(prefs, true), "cut");
  assert.equal(prefs.showMinimap, true);
});

test("persists updates to storage and merges partial patches without clobbering other fields", (t) => {
  const backing = installMemoryStorage(t);
  updatePreferences({ cameraTransition: "cut" });
  assert.equal(readPreferences().cameraTransition, "cut");
  assert.equal(readPreferences().showMinimap, true);

  updatePreferences({ showMinimap: false });
  assert.equal(readPreferences().cameraTransition, "cut");
  assert.equal(readPreferences().showMinimap, false);
  assert.ok(backing.has(PREFERENCES_STORAGE_KEY));

  // Explicit user choice overrides reduced-motion default.
  updatePreferences({ cameraTransition: "fly" });
  assert.equal(effectiveCameraTransition(readPreferences(), true), "fly");

  resetPreferences();
  assert.deepEqual(readPreferences(), DEFAULT_PREFERENCES);
  assert.equal(backing.has(PREFERENCES_STORAGE_KEY), false);
});

test("recovers cleanly from corrupted or unexpected values in storage", (t) => {
  const backing = installMemoryStorage(t);
  backing.set(PREFERENCES_STORAGE_KEY, "{not valid json");
  assert.deepEqual(readPreferences(), DEFAULT_PREFERENCES);

  backing.set(PREFERENCES_STORAGE_KEY, JSON.stringify({ cameraTransition: "teleport", showMinimap: "yes" }));
  assert.deepEqual(readPreferences(), DEFAULT_PREFERENCES);
});

test("continues working in memory when storage throws or is unavailable", (t) => {
  const broken: PreferenceStorage = {
    getItem: () => { throw new Error("SecurityError: storage denied"); },
    setItem: () => { throw new Error("QuotaExceededError"); },
    removeItem: () => { throw new Error("SecurityError"); },
  };
  setPreferenceStorage(broken);
  t.onTestFinished(() => setPreferenceStorage(null));

  assert.deepEqual(readPreferences(), DEFAULT_PREFERENCES);
  const updated = updatePreferences({ cameraTransition: "cut", showMinimap: false, showTechnical: false, showNames: false });
  assert.deepEqual(updated, { cameraTransition: "cut", showMinimap: false, showTechnical: false, showNames: false });
  assert.deepEqual(readPreferences(), { cameraTransition: "cut", showMinimap: false, showTechnical: false, showNames: false });
  assert.deepEqual(resetPreferences(), DEFAULT_PREFERENCES);
});

test("keeps an update in memory when storage reads but refuses writes", (t) => {
  const readOnly: PreferenceStorage = {
    getItem: () => null,
    setItem: () => { throw new Error("QuotaExceededError"); },
    removeItem: () => { throw new Error("SecurityError"); },
  };
  setPreferenceStorage(readOnly);
  t.onTestFinished(() => { resetPreferences(); setPreferenceStorage(null); });

  updatePreferences({ cameraTransition: "cut", showMinimap: false, showTechnical: false, showNames: false });
  assert.deepEqual(readPreferences(), { cameraTransition: "cut", showMinimap: false, showTechnical: false, showNames: false });
});

test("technical details stay hidden until switched on", (t) => {
  installMemoryStorage(t);
  assert.equal(readPreferences().showTechnical, false);
  updatePreferences({ showTechnical: true });
  assert.equal(readPreferences().showTechnical, true);
  updatePreferences({ showMinimap: false });
  assert.equal(readPreferences().showTechnical, true);
});

test("names show until switched off, are saved, and tell listeners at once", (t) => {
  const backing = installMemoryStorage(t);
  assert.equal(readPreferences().showNames, true);
  const heard: boolean[] = [];
  const target = new EventTarget();
  const window = Object.assign(target, { dispatchEvent: target.dispatchEvent.bind(target) });
  t.onTestFinished(() => { Reflect.deleteProperty(globalThis, "window"); });
  Object.defineProperty(globalThis, "window", { value: window, configurable: true });
  onPreferencesChange((prefs) => heard.push(prefs.showNames));
  updatePreferences({ showNames: false });
  assert.equal(readPreferences().showNames, false);
  assert.match(backing.get(PREFERENCES_STORAGE_KEY) ?? "", /"showNames":false/);
  updatePreferences({ showMinimap: false });
  assert.equal(readPreferences().showNames, false, "another change keeps names hidden");
  updatePreferences({ showNames: true });
  assert.deepEqual(heard, [false, false, true]);
});
