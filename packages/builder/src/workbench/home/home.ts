// Projects page actions: switching the starter panel and focusing its first control or, on a setup step, its title.
import { isProjectKind } from "../../simulation/catalog/index.ts";
import type { ViewState } from "../shared/index.ts";
import { setupOf } from "./home-parts.tsx";

// Opens a Projects page view (welcome, saved, a new simulation step, presets or folder) and focuses its first control.
export function showStarter(id: string, ui: ViewState, render: () => void, app: ParentNode): void {
  const previous = ui.start;
  const next = id === "projects" ? "saved" : id;
  const url = new URL(location.href);
  let urlChanged = false;
  if (url.hash === "#saved-projects" && next !== "saved") {
    url.hash = "";
    urlChanged = true;
  }
  if ((next === "new" || setupOf(next)) && url.searchParams.get("start") !== next) {
    url.searchParams.set("start", next);
    urlChanged = true;
  } else if (url.searchParams.has("start") && url.searchParams.get("start") !== next) {
    url.searchParams.delete("start");
    urlChanged = true;
  }
  if (urlChanged) history.replaceState(history.state, "", url);
  if (next === "presets" && isProjectKind(previous)) ui.starterType = previous;
  ui.earlyPicker = undefined;
  ui.start = next;
  ui.navOpen = false;
  render();
  app.querySelector<HTMLElement>(".work-area")?.scrollTo({ top: 0, left: 0 });
  const targets: Record<string, string> = {
    saved: "#saved-search, .saved-projects .projects-search-btn, .saved-projects .recent-project",
    new: ".ns-btn-primary[data-start-scene], #starter-title",
    presets: ".starter-tabs [aria-pressed=true]",
    folder: "#open-folder-panel button",
    welcome: `[data-action="starter"][data-id="${previous}"]`,
  };
  const target = targets[next] ?? (setupOf(next) ? ".ns-btn-primary[data-start-scene], #starter-title" : "#starter-title");
  const el =
    [...app.querySelectorAll<HTMLElement>(target)].find((node) => node.getClientRects().length) ||
    app.querySelector<HTMLElement>(".welcome-tools button, .ns-btn-primary, .v33h-cta");
  el?.focus({ preventScroll: true });
}
