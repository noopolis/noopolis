// How much of the pane's bottom the map controls take, as --map-dock-clearance on the world pane, so the toolbox
// above them (the World card, Edit world) stops short of them and scrolls inside instead of covering them.
import * as React from "react";

function measure(stage: HTMLElement): void {
  const pane = stage.querySelector<HTMLElement>(".orbit-pane"), dock = stage.querySelector<HTMLElement>(".map-dock");
  const hud = stage.querySelector<HTMLElement>(".world-hud");
  const panel = stage.closest<HTMLElement>(".map-panel");
  if (!pane || !dock || !hud) return;
  const box = pane.getBoundingClientRect(), controls = dock.getBoundingClientRect(), card = hud.getBoundingClientRect();
  // Only controls anchored in the lower half under the card count; a tall minimap on iPad can cross mid-height,
  // so test the dock's bottom edge rather than its top edge.
  const under = controls.height > 0 && controls.left < card.right && controls.bottom > box.top + box.height / 2;
  const value = (under ? Math.round(box.bottom - controls.top) : 0) + "px";
  if (pane.style.getPropertyValue("--map-dock-clearance") !== value) pane.style.setProperty("--map-dock-clearance", value);
  if (panel) {
    const dockBottom = controls.height > 0 ? Math.round(box.bottom - controls.top) + "px" : "0px";
    if (panel.style.getPropertyValue("--map-dock-clearance") !== dockBottom) {
      panel.style.setProperty("--map-dock-clearance", dockBottom);
    }
  }
}

/** Keeps --map-dock-clearance in step with the pane and the map controls' size and the palette moving the controls above playback. */
export function useDockClearance(stage: React.RefObject<HTMLElement | null> | undefined, paletteOpen: boolean): void {
  React.useLayoutEffect(() => {
    const host = stage?.current;
    if (!host) return;
    const watcher = new ResizeObserver(() => measure(host));
    watcher.observe(host);
    const dock = host.querySelector(".map-dock");
    if (dock) watcher.observe(dock);
    measure(host);
    return () => watcher.disconnect();
  }, [stage, paletteOpen]);
}
