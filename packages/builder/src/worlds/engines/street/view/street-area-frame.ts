// Frames an area of the city on request, with no place selected and no cutaway opened: the station and the camera wall
// look at the neighbourhood their cameras stand in. A camera opens its place and closes it again the same way (a visit
// never selects the place, so no inspector opens and none is left behind). The view it left is kept once and put back exactly when asked.
// The request is a DOM event on the world's pane, so the pages that ask need nothing of the engine's internals.
import { sceneCamera as cityCamera, type Bounds4, type SceneCamera } from "../../../shared/layout/index.ts";
import type { CameraFlight } from "../../../shared/view/index.ts";
import type { StreetReturnView } from "./street-return-view.ts";
import type { StreetUi } from "./street-view-types.ts";

export const FRAME_AREA_EVENT = "noopolis-frame-area";
export const VISIT_PLACE_EVENT = "noopolis-visit-place";
export interface FrameAreaDetail { ids: readonly string[] | null }
export interface VisitPlaceDetail { id: string | null }

export interface AreaFrameHost {
  pane: HTMLElement;
  signal: AbortSignal;
  ui: StreetUi;
  returnView: StreetReturnView;
  flight: CameraFlight;
  boundsOf(id: string): Bounds4 | undefined;
  camera(): SceneCamera | undefined;
  /** True while a building's interior is open: that view is not the free city view to frame. */
  inside(): boolean;
  scope(): { bounds: Bounds4; height: number };
  size(): { w: number; h: number };
  worldFit(): number;
  draw(): void;
  /** Opens a place's cutaway without selecting it, and closes whatever is open. */
  visit(id: string): void;
  leave(): void;
}

const PAD = 0.35;

export function streetAreaFrame(host: AreaFrameHost): void {
  host.pane.addEventListener(FRAME_AREA_EVENT, (event) => {
    const detail = event instanceof CustomEvent ? event.detail as FrameAreaDetail : null;
    if (!detail) return;
    if (!detail.ids) {
      host.flight.cancel();
      if (host.returnView.restore(host.ui)) host.draw();
      return;
    }
    const from = host.camera();
    const boxes = detail.ids.map(host.boundsOf).filter((box): box is Bounds4 => !!box);
    if (!from || host.inside() || !boxes.length) return;
    const [l, r, n, f] = boxes.reduce((all, box) => [Math.min(all[0], box[0]), Math.max(all[1], box[1]), Math.min(all[2], box[2]), Math.max(all[3], box[3])] as Bounds4);
    const padX = Math.max(20, (r - l) * PAD), padZ = Math.max(20, (f - n) * PAD);
    const area: Bounds4 = [l - padX, r + padX, n - padZ, f + padZ];
    const { bounds, height } = host.scope(), { w, h } = host.size();
    host.returnView.remember(host.ui, from, { bounds, height });
    const state: StreetUi = { ...host.ui, zoom: 1, orbitPan: { x: 0, y: 0 }, cityAnchor: null };
    const end = cityCamera(area, height, state, w, h);
    host.ui.cityAnchor = [...end.center];
    host.flight.flyTo(host.ui, from, end, cityCamera(bounds, height, state, w, h).fit, host.draw, { minScale: host.worldFit() });
  }, { signal: host.signal });
  host.pane.addEventListener(VISIT_PLACE_EVENT, (event) => {
    const detail = event instanceof CustomEvent ? event.detail as VisitPlaceDetail : null;
    if (detail?.id) host.visit(detail.id); else if (detail) host.leave();
  }, { signal: host.signal });
}
