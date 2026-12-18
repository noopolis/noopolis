// Mounted worlds cache the Names preference for frame-time reads. With no world watching, read it directly so
// opening a new world picks up changes made while the previous one was closed.
import { onPreferencesChange, readPreferences } from "../../core/index.ts";

let shown: boolean | undefined, watchers = 0;

export function namesShown(): boolean {
  return shown ?? readPreferences().showNames;
}

export function onNamesChange(redraw: () => void, signal: AbortSignal): void {
  if (signal.aborted) return;
  let last = shown = namesShown();
  watchers++;
  onPreferencesChange((prefs) => {
    shown = prefs.showNames;
    if (shown !== last) {
      last = shown;
      redraw();
    }
  }, signal);
  signal.addEventListener("abort", () => { if (--watchers === 0) shown = undefined; }, { once: true });
}
