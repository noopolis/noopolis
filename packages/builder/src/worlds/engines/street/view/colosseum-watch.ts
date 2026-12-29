// Who starts the show with ships from the place's sheet stands outside, where the awning and the walls hide the arena: the
// view flies over it and keeps the arena clear of the sheet. An eye in the street or in a capture stays where it is.
import { sceneCamera, type SceneCamera } from "../../../shared/layout/index.ts";
import { collectHudObstacles, type CameraFlight } from "../../../shared/view/index.ts";
import { cityMapFor } from "../layout/city-map-crop.ts";
import type { DrawnStreetScene } from "../three/street-drawing.ts";
import { colosseumView } from "./colosseum.ts";
import { frameStreetLandmark } from "./street-station-view.ts";
import type { StreetUi } from "./street-view-types.ts";

/** What bars and sheets leave free of a canvas this large: under those at the top, over one at the bottom, beside one at the right. */
export function freeOf(taken: readonly { readonly x: number; readonly y: number; readonly w: number; readonly h: number }[], w: number, h: number): readonly [left: number, top: number, right: number, bottom: number] {
  const over = taken.filter((r) => r.y < h * .15 && r.h < h * .2), wide = taken.filter((r) => r.y > h * .15 && r.w > w * .5), beside = taken.filter((r) => r.x > w * .4 && r.w < w * .5 && r.h > h * .2);
  return [0, Math.max(0, ...over.map((r) => r.y + r.h)), Math.min(w, ...beside.map((r) => r.x)), Math.min(h, ...wide.map((r) => r.y))];
}

export function watchShips(pane: HTMLElement, city: DrawnStreetScene, space: HTMLElement, ui: StreetUi, camera: () => SceneCamera | undefined, flight: CameraFlight, draw: () => void, signal: AbortSignal): void {
  pane.addEventListener("noopolis:ships", () => {
    const from = camera();
    if (!from || from.perspective || ui.captureFov || !pane.dataset["ships"]?.startsWith("ready")) return;
    const view = city.mapCity === "rome" ? colosseumView(cityMapFor(city.mapCity, city.mapArea)) : undefined;
    if (!view) return;
    const { clientWidth: w, clientHeight: h } = space, [left, top, right, bottom] = freeOf(collectHudObstacles(space), w, h), rise = Math.sin(view.tilt), [long, wide] = view.half;
    Object.assign(ui, { yaw: view.yaw, tilt: view.tilt });
    // The arena fills two thirds of the free part; the middle of that part is so many units from the middle of the canvas.
    const scale = Math.min(.66 * (right - left) / (2 * long), .8 * (bottom - top) / (2 * wide * rise)), one = sceneCamera([-1, 1, -1, 1], .45, { ...ui, zoom: 1, orbitPan: { x: 0, y: 0 } }, w, h, ui.cityPlan).scale;
    const x = (w - left - right) / 2 / scale, y = (h - top - bottom) / 2 / scale / rise, c = Math.cos(view.yaw), s = Math.sin(view.yaw), [ax, ay, az] = view.at, at = [ax + c * x + s * y, ay, az - s * x + c * y];
    frameStreetLandmark({ at, anchor: at, span: one / scale }, city, space, ui, from, flight, draw, from.fit);
  }, { signal });
}
