import { screenToPlane, type Point, type SceneCamera } from "../../../shared/layout/index.ts";
import type { StreetBuilding } from "../layout/street-scene.ts";
import type { StreetUi } from "./street-view-types.ts";

// Keep the current view pixels fixed when switching scope (deselecting, panning far away, or picking an adjacent
// building directly) so there is zero camera jump, flyover, or automatic zoom-out.
export function rebaseCameraInPlace(
  camera: SceneCamera,
  ui: StreetUi,
  planeY: number,
  nextFit: (anchor: Point) => number,
): Point {
  const center = screenToPlane(camera, camera.w / 2, camera.h / 2, planeY);
  const fit = nextFit(center);
  ui.cityAnchor = [...center];
  ui.orbitPan = { x: 0, y: 0 };
  if (fit > 0) ui.zoom = camera.scale / fit;
  return center;
}

const farMargin = (camera: Pick<SceneCamera, "w" | "h">): number => Math.min(camera.w, camera.h) * 0.2;

/** True when a building's projected bounding box has been panned well outside the viewport. */
export function buildingFarFromView(camera: SceneCamera, building: StreetBuilding): boolean {
  const hw = building.shell.width / 2, hd = building.shell.depth / 2;
  const y0 = building.shell.base, y1 = y0 + building.shell.height;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const dx of [-hw, hw]) for (const dz of [-hd, hd]) for (const y of [y0, y1]) {
    const p = camera.project([building.x + dx, y, building.z + dz]);
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const m = farMargin(camera);
  return maxX < -m || minX > camera.w + m || maxY < -m || minY > camera.h + m;
}

/** True when a world point (agent or landmark) has been panned well outside the viewport. */
export function pointFarFromView(camera: SceneCamera, point: Point): boolean {
  const p = camera.project(point);
  const m = farMargin(camera);
  return p.x < -m || p.x > camera.w + m || p.y < -m || p.y > camera.h + m;
}
