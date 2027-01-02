import type { SceneCamera } from "../../../shared/layout/index.ts";
import type { TrafficInstance, TrafficPose } from "../../../shared/three/index.ts";

export function captureStreetTraffic(signal: AbortSignal, camera: () => SceneCamera | undefined,
  entities: () => readonly (TrafficPose | TrafficInstance)[], hide: (actors: Set<string> | undefined) => void): void {
  if (new URLSearchParams(location.search).get("capture") !== "landing") return;
  window.addEventListener("noopolis:capture-traffic", (event) => {
    const view = camera();
    if (!(event instanceof CustomEvent) || !view) return;
    const items = entities().flatMap((item) => {
      if (!item.at || item.underground || item.parked) return [];
      const { x, y, depth } = view.project(item.at);
      if (x < 0 || y < 0 || x >= view.w || y >= view.h) return [];
      return [{ id: item.id, mode: item.mode, x, y, depth, at: item.at, heading: item.heading, stopped: typeof item.stop === "string",
        ...(typeof item.surface === "string" && { surface: item.surface }),
        ...(typeof item.service === "string" && { service: item.service }) }];
    });
    (event.detail as { items: typeof items }).items = items;
  }, { signal });
  window.addEventListener("noopolis:capture-hide-actors", (event) => {
    if (!(event instanceof CustomEvent)) return;
    hide(Array.isArray(event.detail) ? new Set<string>(event.detail) : undefined);
  }, { signal });
}
