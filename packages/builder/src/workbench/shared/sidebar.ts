// The sidebar beside the work area. The Add panel, the world builder and a local run each take its place while they
// are open, so every way into the sidebar closes them first. Leaving the world builder drops it from the address and
// plays the world on.
import type { ViewState } from "./view-state.ts";

type Panels = Pick<ViewState, "shelf" | "worldBuilderOpen" | "liveRunOpen" | "inspectorOpen">;

// Keeps the address in step with the world builder, so a reload opens it again.
export function syncBuilderUrl(open: boolean): void {
  const url = new URL(location.href);
  if (open) url.searchParams.set("builder", "world");
  else url.searchParams.delete("builder");
  if (url.href !== location.href) history.replaceState(history.state, "", url);
}

// Tells the world and the playback that editing started (the world pauses) or ended (it plays on).
export function notifyWorldMode(open: boolean): void {
  window.dispatchEvent(new CustomEvent("noopolis:world-mode", { detail: { mode: open ? "edit" : "live" } }));
  window.dispatchEvent(new CustomEvent("noopolis:live-playback", { detail: { action: open ? "pause-for-edit" : "resume-from-edit" } }));
}

export function closeWorldBuilder(ui: Panels): void {
  if (!ui.worldBuilderOpen) return;
  ui.worldBuilderOpen = false;
  syncBuilderUrl(false);
  notifyWorldMode(false);
}

// Opens the sidebar on whatever the caller selected.
export function openSidebar(ui: Panels): void {
  closeWorldBuilder(ui);
  ui.shelf = false;
  ui.liveRunOpen = false;
  ui.inspectorOpen = true;
}
