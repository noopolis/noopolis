// The loading line stays up until the world's first view is complete: the engine in, and on a real map the
// tiles in view built (the street view stamps how many are still waiting, data-map-tiles-pending). Panning
// later builds tiles too, but that is not loading, so only the first view counts.
import * as React from "react";
import { trackLayer } from "../shared/index.ts";

/** Reports the "world" layer from mount until the pane's first view has every tile in view drawn. */
export function useFirstViewLoading(stage: React.RefObject<HTMLElement | null> | undefined): void {
  React.useEffect(() => {
    const pane = stage?.current?.querySelector<HTMLElement>(".orbit-pane");
    if (!pane) return;
    const done = trackLayer("world");
    let frame = 0;
    const settled = (): boolean => pane.dataset["worldLayer"] === "meshes" && (pane.dataset["mapTilesPending"] ?? "0") === "0";
    const finish = (): void => { watcher.disconnect(); cancelAnimationFrame(frame); done(); };
    // The first paint after the engine mounts stamps the tile count, so a settled pane is read again a frame later.
    const check = (): void => {
      cancelAnimationFrame(frame);
      if (settled()) frame = requestAnimationFrame(() => { if (settled()) finish(); });
    };
    const watcher = new MutationObserver(check);
    watcher.observe(pane, { attributes: true, attributeFilter: ["data-world-layer", "data-map-tiles-pending"] });
    check();
    return finish;
  }, [stage]);
}
