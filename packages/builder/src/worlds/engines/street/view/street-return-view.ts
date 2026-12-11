// The city view a visitor left to look inside a building: closing the interior flies back to it instead of leaving
// the camera zoomed in on the building's walls.
import type { SceneCamera } from "../../../shared/layout/index.ts";
import type { CameraFlight, FlyToOptions } from "../../../shared/view/index.ts";
import type { StreetUi } from "./street-view-types.ts";

export interface ReturnView { zoom: number; anchor: number[] | null }

/** Remembers the free city view once, before the first flight into a building; later flights keep the first. */
export interface StreetReturnView {
  remember(ui: StreetUi): void;
  /** Flies from `from` back to the remembered view (the whole city when none was kept) and forgets it. */
  flyBack(ui: StreetUi, from: SceneCamera, frame: (zoom: number) => SceneCamera, flight: CameraFlight, draw: () => void, options: FlyToOptions): void;
}

export function streetReturnView(): StreetReturnView {
  let saved: ReturnView | null = null;
  return {
    remember(ui) {
      if (!saved && !ui.cityTarget) saved = { zoom: ui.zoom || 1, anchor: ui.cityAnchor ? [...ui.cityAnchor] : null };
    },
    flyBack(ui, from, frame, flight, draw, options) {
      const back = saved ?? { zoom: 1, anchor: null };
      saved = null;
      ui.cityAnchor = back.anchor;
      const next = frame(back.zoom);
      flight.flyTo(ui, from, next, next.fit, draw, options);
    },
  };
}
