import type { Point, SceneCamera } from "../../../shared/layout/scene-camera.ts";
import { pivotOn } from "../../../shared/three/city-cutaway.ts";
import type { StreetUi } from "./street-view-types.ts";

// Pivot the view on a point without moving it on screen; the anchor is a point from here on.
export function pivotStreet(camera: SceneCamera, state: StreetUi, point: Point): void {
  const pivot = { orbitPan: state.orbitPan, cityAnchor: point };
  pivotOn(camera, pivot, point);
  state.orbitPan = pivot.orbitPan;
  state.cityAnchor = [...pivot.cityAnchor];
}
