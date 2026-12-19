// Projects page actions: switching the starter panel and focusing its first control.
import { isProjectKind } from "../../simulation/catalog/index.ts";
import type { ViewState } from "../shared/index.ts";

// Opens a starter panel (welcome, saved, presets, folder or a blank project kind) and focuses its first control.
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
  const target =
    id === "saved"
      ? "#saved-search, .v33-gallery .v33-project-open, .v33-gallery-cta"
      : id === "presets"
        ? ".starter-tabs [aria-pressed=true]"
        : id === "folder"
          ? "#open-folder-panel button"
          : id === "welcome"
            ? `[data-action="starter"][data-id="${previous}"]`
            : "#blank-project [name=name]";
  const el =
    [...app.querySelectorAll<HTMLElement>(target)].find((node) => node.getClientRects().length) ||
    app.querySelector<HTMLElement>(".welcome-tools button");
  el?.focus({ preventScroll: true });
}
