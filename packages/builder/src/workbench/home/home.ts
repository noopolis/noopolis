// Projects page actions: switching the starter panel and focusing its first control or, on a setup step, its title.
import { isProjectKind } from "../../simulation/catalog/index.ts";
import type { ViewState } from "../shared/index.ts";
import { setupOf } from "./home-parts.tsx";

// Opens a Projects page view (home, library, a new simulation step, presets or folder) and focuses its first control.
export function showStarter(id: string, ui: ViewState, render: () => void, app: ParentNode): void {
  const previous = ui.start;
  const url = new URL(location.href);
  let urlChanged = false;
  if (url.hash === "#saved-projects" && id !== "saved") {
    url.hash = "";
    urlChanged = true;
  }
  if (url.searchParams.has("start") && url.searchParams.get("start") !== id) {
    url.searchParams.delete("start");
    urlChanged = true;
  }
  if (urlChanged) history.replaceState(history.state, "", url);
  if (id === "presets" && isProjectKind(previous)) ui.starterType = previous;
  ui.start = id;
  ui.navOpen = false;
  render();
  const targets: Record<string, string> = {
    saved: ".v33h-library .v33h-card",
    projects: ".v33h-library .v33h-card",
    new: ".v33h-kinds .v33h-card",
    presets: ".starter-tabs [aria-pressed=true]",
    folder: "#open-folder-panel button",
    welcome: `[data-action="starter"][data-id="${previous}"]`,
  };
  const target = targets[id] ?? (setupOf(id)?.step === "review" ? ".v33h-primary" : "#starter-title");
  const el =
    [...app.querySelectorAll<HTMLElement>(target)].find((node) => node.getClientRects().length) ||
    app.querySelector<HTMLElement>(".v33h-cta");
  el?.focus({ preventScroll: true });
}
