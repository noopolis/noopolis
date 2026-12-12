import { placeBounds, sceneCamera, screenToPlane, type Point, type SceneCamera } from "../../../shared/layout/index.ts";
import { pivotOn } from "../../../shared/three/index.ts";
import type { StreetBuilding } from "../layout/street-scene.ts";
import type { StreetUi } from "./street-view-types.ts";

// Pivot the view on a point without moving it on screen; the anchor is a point from here on.
export function pivotStreet(camera: SceneCamera, state: StreetUi, point: Point): void {
  const pivot = { orbitPan: state.orbitPan, cityAnchor: point };
  pivotOn(camera, pivot, point);
  state.orbitPan = pivot.orbitPan;
  state.cityAnchor = [...pivot.cityAnchor];
}

// Rebase the orbit pivot onto the screen-centre point on the active floor/ground plane (y = planeY).
export function pivotStreetCenter(camera: SceneCamera, state: StreetUi, planeY = 0): [number, number, number] {
  const point = screenToPlane(camera, camera.w / 2, camera.h / 2, planeY);
  pivotStreet(camera, state, point);
  return point;
}

// Where the selected thing is: an agent where it stands now, a place where it is named (or on its open floor).
export interface OrbitSources {
  focus?: Point | undefined;
  agentAt(id: string): readonly number[] | undefined;
  placeAt(id: string): readonly number[] | undefined;
}

/** Prefer a visible selection, then the open floor or landmark, then the centre of the view. */
export function pivotForOrbit(camera: SceneCamera, state: StreetUi, planeY: number, sources: OrbitSources): Point {
  const id = state.selected, selected = id ? sources.agentAt(id) ?? sources.placeAt(id) : undefined;
  for (const point of [selected, sources.focus]) {
    if (!point) continue;
    const [x, y, z] = point;
    if (x === undefined || y === undefined || z === undefined || ![x, y, z].every(Number.isFinite)) continue;
    const p = camera.project(point);
    if (p.x >= 0 && p.y >= 0 && p.x <= camera.w && p.y <= camera.h) {
      pivotStreet(camera, state, point);
      return point;
    }
  }
  return pivotStreetCenter(camera, state, planeY);
}

/** The least zoom a floor open high up a building allows: out to the whole building and no further, so zooming out
 *  never leaves the place for the city around its foot. Ground floors keep the city's own limit (undefined). */
export function placeZoomFloor(target: StreetBuilding, floor: number, camera: SceneCamera, state: StreetUi): number | undefined {
  if (floor <= 0) return undefined;
  const whole = sceneCamera(placeBounds(target), target.shell.base + target.shell.height,
    { ...state, zoom: 1, orbitPan: { x: 0, y: 0 } }, camera.w, camera.h, state.cityPlan);
  return Math.min(1, whole.fit * .8 / camera.fit);
}
