// Whether this browser shows names over bodies (Settings > General > Names), read once and kept current, so the label
// layers can ask every frame without touching storage.
import { onPreferencesChange, readPreferences } from "../../core/index.ts";

let shown: boolean | undefined;

/** Whether names over agents and other named bodies show, in every world. */
export function namesShown(): boolean {
  if (shown === undefined) {
    shown = readPreferences().showNames;
    onPreferencesChange((prefs) => { shown = prefs.showNames; });
  }
  return shown;
}

/** Calls `redraw` whenever the setting changes, once namesShown() already reads the new value. */
export function onNamesChange(redraw: () => void, signal: AbortSignal): void {
  let last = namesShown();
  onPreferencesChange((prefs) => {
    shown = prefs.showNames;
    if (prefs.showNames !== last) redraw();
    last = prefs.showNames;
  }, signal);
}
