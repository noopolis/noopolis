// Preserve the opening picture until the engine can show the first real view.
import * as React from "react";
import { WORLD_FIRST_VIEW_READY_EVENT } from "../../worlds/contract/index.ts";
import { trackLayer } from "../shared/index.ts";

function fadeOpeningPicture(pane: HTMLElement): void {
  const picture = pane.querySelector<HTMLElement>(".opening-world-cover");
  if (!picture) return;
  picture.dataset["worldReady"] = "";
  const transitions = pane.querySelector("#orbit")?.getAnimations() ?? [];
  if (transitions.length) void Promise.allSettled(transitions.map(({ finished }) => finished)).then(() => picture.remove());
  else picture.remove();
}

/** Tracks loading until the first usable rendered city view can replace its opening picture. */
export function useFirstViewLoading(stage: React.RefObject<HTMLElement | null> | undefined): void {
  React.useEffect(() => {
    const pane = stage?.current?.querySelector<HTMLElement>(".orbit-pane");
    if (!pane) return;
    const done = trackLayer("world");
    let frame = 0;
    const visible = (): boolean => pane.dataset["worldLayer"] === "meshes" &&
      (Number(pane.dataset["mapTiles"]) > 0 || (pane.dataset["mapTilesPending"] ?? "0") === "0");
    const cleanup = (): void => { watcher.disconnect(); cancelAnimationFrame(frame); done(); };
    const check = (): void => {
      cancelAnimationFrame(frame);
      // The first engine paint also sets the tile counts. Read them again on the next frame.
      if (visible()) frame = requestAnimationFrame(() => {
        if (!visible()) return;
        fadeOpeningPicture(pane);
        pane.dispatchEvent(new Event(WORLD_FIRST_VIEW_READY_EVENT));
        cleanup();
      });
    };
    const watcher = new MutationObserver(check);
    watcher.observe(pane, { attributes: true, attributeFilter: ["data-world-layer", "data-map-tiles", "data-map-tiles-pending"] });
    check();
    return cleanup;
  }, [stage]);
}
