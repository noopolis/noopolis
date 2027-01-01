// The city view a visitor left to look inside a building: closing the interior flies back to it instead of leaving
// the camera zoomed in on the building's walls.
import type { Bounds4, SceneCamera } from "../../../shared/layout/index.ts";
import type { CameraFlight, FlyToOptions } from "../../../shared/view/index.ts";
import type { StreetUi } from "./street-view-types.ts";

/** The frame the city view was drawn in: the city or neighbourhood it showed, with its bounds and height. */
export interface ReturnScope { id: string; bounds: Bounds4; height: number }
export interface ReturnView { zoom: number; anchor: number[] | null; scope?: ReturnScope | undefined }

/** Remembers the free city view once, before the first flight into a building; later flights keep the first. */
export interface StreetReturnView {
  /** `camera` is the view as drawn: a panned view is kept as the point it is centred on. */
  remember(ui: StreetUi, camera?: SceneCamera, scope?: ReturnScope): void;
  /** The frame to draw the city in again, while a view is kept. */
  scope(): ReturnScope | undefined;
  /** Puts the remembered view back at once, no flight; false when none was kept. */
  restore(ui: StreetUi): boolean;
  /** Forgets any remembered overview so later actions stay in place. */
  clear(): void;
  /** Flies from `from` back to the remembered view (the whole city when none was kept) and forgets it. */
  flyBack(ui: StreetUi, from: SceneCamera, frame: (zoom: number) => SceneCamera, flight: CameraFlight, draw: () => void, options: FlyToOptions): void;
}

export function streetReturnView(): StreetReturnView {
  let saved: ReturnView | null = null;
  return {
    remember(ui, camera, scope) {
      if (saved || ui.cityTarget) return;
      const { x, y } = ui.orbitPan;
      // The pan folded into the point the view is centred on, so the same pivot with no pan draws the same view.
      const anchor = camera && (x !== 0 || y !== 0)
        ? camera.center.map((c, i) => c - (x * (camera.right[i] ?? 0) + y * (camera.down[i] ?? 0)) / camera.scale)
        : ui.cityAnchor ? [...ui.cityAnchor] : null;
      saved = { zoom: ui.zoom || 1, anchor, scope };
    },
    scope: () => saved?.scope,
    restore(ui) {
      if (!saved) return false;
      ui.zoom = saved.zoom;
      ui.cityAnchor = saved.anchor;
      ui.orbitPan = { x: 0, y: 0 };
      saved = null;
      return true;
    },
    clear() { saved = null; },
    flyBack(ui, from, frame, flight, draw, options) {
      const back = saved ?? { zoom: 1, anchor: null };
      saved = null;
      ui.cityAnchor = back.anchor;
      const next = frame(back.zoom);
      flight.flyTo(ui, from, next, next.fit, draw, options);
    },
  };
}
