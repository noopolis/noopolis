import { expect, it } from "vitest";
import { setPreferenceStorage, updatePreferences, type PreferenceStorage } from "../../core/index.ts";
import { namesShown, onNamesChange } from "./names-shown.ts";

it("names show by default, hide and show again at once when the setting changes, and redraw each world once", () => {
  const data = new Map<string, string>();
  const storage: PreferenceStorage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); }, removeItem: (k) => { data.delete(k); } };
  setPreferenceStorage(storage);
  const target = new EventTarget();
  Object.defineProperty(globalThis, "window", { value: target, configurable: true });
  const abort = new AbortController();
  try {
    expect(namesShown()).toBe(true);
    let redraws = 0;
    const seen: boolean[] = [];
    onNamesChange(() => { redraws++; seen.push(namesShown()); }, abort.signal);
    updatePreferences({ showNames: false });
    expect(namesShown()).toBe(false);
    updatePreferences({ showMinimap: false });
    expect(redraws, "another setting does not redraw the names").toBe(1);
    updatePreferences({ showNames: true });
    expect(namesShown()).toBe(true);
    expect(seen, "each redraw already reads the new value").toEqual([false, true]);
    abort.abort();
    updatePreferences({ showNames: false });
    expect(redraws, "a closed world stops listening").toBe(2);
    expect(namesShown(), "a new world reads changes made while closed").toBe(false);
  } finally {
    abort.abort();
    setPreferenceStorage(null);
    Reflect.deleteProperty(globalThis, "window");
  }
});
