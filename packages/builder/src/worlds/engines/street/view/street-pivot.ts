import { screenToPlane, type Point, type SceneCamera } from "../../../shared/layout/scene-camera.ts";
import { pivotOn } from "../../../shared/three/city-cutaway.ts";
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
