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
export const EYE_EVENT = "noopolis-eye-view";
/** Asked of a pane whose place is open: stand at eye level and look at the room's front desk and a plant; `seen` says whether the room had them. */
/** With `off`, instead take a `watch` eye back to the sky at once (the camera's angle went back to overhead). */
export interface EyeViewDetail { seen?: boolean; off?: boolean }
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
  /** Stands an eye in the open room looking at its front desk and a plant; false when it cannot. */
  eye(): boolean;
  /** Takes that eye out of the room, back to the sky; nothing when none stands. */
  unwatch(): void;
}

const PAD = 0.08;

export function streetAreaFrame(host: AreaFrameHost): void {
  host.pane.addEventListener(FRAME_AREA_EVENT, (event) => {
    const detail = event instanceof CustomEvent ? event.detail as FrameAreaDetail : null;
    if (!detail) return;
    if (!detail.ids) {
      delete host.pane.dataset["areaFramed"];
      host.flight.cancel();
      if (host.returnView.restore(host.ui)) host.draw();
      return;
    }
    const from = host.camera();
    const boxes = detail.ids.map(host.boundsOf).filter((box): box is Bounds4 => !!box);
    if (!from || host.inside() || !boxes.length) return;
    const { bounds, height } = host.scope(), { w, h } = host.size();
    const [l, r, n, f] = boxes.reduce((all, box) => [Math.min(all[0], box[0]), Math.max(all[1], box[1]), Math.min(all[2], box[2]), Math.max(all[3], box[3])] as Bounds4);
    const area: Bounds4 = [l, r, n, f];
    host.returnView.remember(host.ui, from, { bounds, height });
    const state: StreetUi = { ...host.ui, zoom: 1, orbitPan: { x: 0, y: 0 }, cityAnchor: null };
    // Each place's box is projected on its own, so places far apart on a slant do not drag the whole rectangle in.
    const inset = detail.inset ?? { left: 0, right: 0, top: 0, bottom: 0 };
    const clearW = Math.max(80, w - inset.left - inset.right), clearH = Math.max(80, h - inset.top - inset.bottom);
    const base = cityCamera(area, height, state, w, h);
    const heights = [0, 24];
    const corners = boxes.flatMap(([bl, br, bn, bf]) => [[bl, bn], [bl, bf], [br, bn], [br, bf]].flatMap(([x = 0, z = 0]) => heights.map((y) => base.project([x, y, z]))));
    const xs = corners.map((c) => c.x), ys = corners.map((c) => c.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const room = 1 - 2 * PAD;
    const factor = Math.min((clearW * room) / Math.max(1, x1 - x0), (clearH * room) / Math.max(1, y1 - y0));
    const zoomed: StreetUi = { ...state, zoom: factor };
    const sx = (inset.left - inset.right) / 2, sy = (inset.top - inset.bottom) / 2;
    const panX = sx - factor * ((x0 + x1) / 2 - w / 2), panY = sy - factor * ((y0 + y1) / 2 - h / 2);
    const scaled = cityCamera(area, height, zoomed, w, h);
    const pivot = scaled.center.map((c, i) => c - (panX * (scaled.right[i] ?? 0) + panY * (scaled.down[i] ?? 0)) / scaled.scale);
    const end = cityCamera(area, height, zoomed, w, h, false, [pivot[0] ?? 0, pivot[1] ?? 0, pivot[2] ?? 0]);
    host.ui.cityAnchor = [...end.center];
    host.flight.flyTo(host.ui, from, end, cityCamera(bounds, height, state, w, h).fit, host.draw, { minScale: host.worldFit() });
    host.pane.dataset["areaFramed"] = detail.ids.join(",");
  }, { signal: host.signal });
  host.pane.addEventListener(FRONTAGE_EVENT, (event) => {
    if (event instanceof CustomEvent && event.detail) { const ask = event.detail as FrontageDetail; const yaw = host.frontage(ask.id); if (yaw !== undefined) ask.yaw = yaw; }
  }, { signal: host.signal });
  host.pane.addEventListener(EYE_EVENT, (event) => {
    if (event instanceof CustomEvent && event.detail) { const ask = event.detail as EyeViewDetail; if (ask.off) host.unwatch(); else ask.seen = host.eye(); }
  }, { signal: host.signal });
  host.pane.addEventListener(VISIT_PLACE_EVENT, (event) => {
    const detail = event instanceof CustomEvent ? event.detail as VisitPlaceDetail : null;
    if (detail?.id) host.visit(detail.id); else if (detail) host.leave();
  }, { signal: host.signal });
}
