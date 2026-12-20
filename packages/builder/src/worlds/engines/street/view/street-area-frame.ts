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
/** Screen the area must stay clear of, in pixels of the pane: panels, docks, the top bar. */
export interface FrameInset { left: number; right: number; top: number; bottom: number }
export interface FrameAreaDetail { ids: readonly string[] | null; inset?: FrameInset }
export const FRONTAGE_EVENT = "noopolis-place-frontage";
/** Asked of a pane: the yaw that looks at a place's front from its street, filled in by the view when its geometry says. */
export interface FrontageDetail { id: string; yaw?: number }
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
  /** The yaw that faces the place's entrance side, when its real footprint and door say which side that is. */
  frontage(id: string): number | undefined;
}

const PAD = 0.08, MIN_PAD = 10;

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
    const padX = Math.max(MIN_PAD, (r - l) * PAD), padZ = Math.max(MIN_PAD, (f - n) * PAD);
    const area: Bounds4 = [l - padX, r + padX, n - padZ, f + padZ];
    const { bounds, height } = host.scope(), { w, h } = host.size();
    host.returnView.remember(host.ui, from, { bounds, height });
    const state: StreetUi = { ...host.ui, zoom: 1, orbitPan: { x: 0, y: 0 }, cityAnchor: null };
    // The area fits the clear part of the pane (beside the panel, above the dock) and sits in the middle of it.
    const inset = detail.inset ?? { left: 0, right: 0, top: 0, bottom: 0 };
    const clearW = Math.max(80, w - inset.left - inset.right), clearH = Math.max(80, h - inset.top - inset.bottom);
    const fitted = cityCamera(area, height, state, clearW, clearH), full = cityCamera(area, height, state, w, h);
    const zoomed: StreetUi = { ...state, zoom: fitted.scale / full.fit };
    const flat = cityCamera(area, height, zoomed, w, h);
    const sx = (inset.left - inset.right) / 2, sy = (inset.top - inset.bottom) / 2;
    const pivot = flat.center.map((c, i) => c - (sx * (flat.right[i] ?? 0) + sy * (flat.down[i] ?? 0)) / flat.scale);
    const end = cityCamera(area, height, zoomed, w, h, false, [pivot[0] ?? 0, pivot[1] ?? 0, pivot[2] ?? 0]);
    host.ui.cityAnchor = [...end.center];
    host.flight.flyTo(host.ui, from, end, cityCamera(bounds, height, state, w, h).fit, host.draw, { minScale: host.worldFit() });
  }, { signal: host.signal });
  host.pane.addEventListener(FRONTAGE_EVENT, (event) => {
    if (event instanceof CustomEvent && event.detail) { const ask = event.detail as FrontageDetail; const yaw = host.frontage(ask.id); if (yaw !== undefined) ask.yaw = yaw; }
  }, { signal: host.signal });
  host.pane.addEventListener(VISIT_PLACE_EVENT, (event) => {
    const detail = event instanceof CustomEvent ? event.detail as VisitPlaceDetail : null;
    if (detail?.id) host.visit(detail.id); else if (detail) host.leave();
  }, { signal: host.signal });
}
