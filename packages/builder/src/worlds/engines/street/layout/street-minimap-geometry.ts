// Pure DOM-free projection and viewport-footprint math for the city minimap.
import { screenToPlane, type AxisView } from "../../../shared/layout/scene-camera.ts";
import type { Point2 } from "./street-path-types.ts";
import type { StreetBounds } from "./street-scene.ts";

export interface MinimapProjection {
  scale: number;
  ox: number;
  oy: number;
  width: number;
  height: number;
  point(x: number, z: number): Point2;
  world(mx: number, my: number): Point2;
  clampWorld(x: number, z: number): Point2;
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** Fits a city's ground bounds [left, right, near, far] into a minimap canvas of (width, height). */
export function minimapProjection(bounds: StreetBounds, width: number, height: number, pad = 8): MinimapProjection | null {
  if (width < 2 || height < 2) return null;
  const [l, r, n, f] = bounds;
  const spanX = Math.max(1, r - l);
  const spanZ = Math.max(1, f - n);
  const usableW = Math.max(1, width - pad * 2);
  const usableH = Math.max(1, height - pad * 2);
  const scale = Math.min(usableW / spanX, usableH / spanZ);
  const cx = (l + r) / 2;
  const cz = (n + f) / 2;
  const ox = width / 2 - cx * scale;
  const oy = height / 2 - cz * scale;
  return {
    scale,
    ox,
    oy,
    width,
    height,
    point: (x, z): Point2 => [ox + x * scale, oy + z * scale],
    world: (mx, my): Point2 => [(mx - ox) / scale, (my - oy) / scale],
    clampWorld: (x, z): Point2 => [clamp(x, l, r), clamp(z, n, f)],
  };
}

/** Projects the four viewport corners onto the ground plane (y = 0) to form the camera footprint quad. */
export function cameraViewQuad(camera: AxisView): readonly [Point2, Point2, Point2, Point2] {
  const tl = screenToPlane(camera, 0, 0, 0);
  const tr = screenToPlane(camera, camera.w, 0, 0);
  const br = screenToPlane(camera, camera.w, camera.h, 0);
  const bl = screenToPlane(camera, 0, camera.h, 0);
  return [[tl[0], tl[2]], [tr[0], tr[2]], [br[0], br[2]], [bl[0], bl[2]]];
}
