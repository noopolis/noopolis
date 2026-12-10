// Dragging stops where zooming stops: the ground under the middle of the view stays inside the area the view may show
// (a neighbourhood's frame, or the whole city), so the map can never be dragged off into empty space.
import type { Bounds4, Point, ScreenPoint } from "../layout/index.ts";

interface PanCamera { w: number; h: number; project(point: Point): Pick<ScreenPoint, "x" | "y"> }

/** How far the pan must move so the ground under the middle of the view stays inside the area; 0 when it is. */
export function panBackInside(camera: PanCamera, bounds: Bounds4): { x: number; y: number } {
  const [l, r, b, t] = bounds;
  // The camera is affine on the ground: read its map from three points, then find the ground under the middle.
  const o = camera.project([0, 0, 0]), ex = camera.project([1, 0, 0]), ez = camera.project([0, 0, 1]);
  const ax = ex.x - o.x, ay = ex.y - o.y, bx = ez.x - o.x, by = ez.y - o.y, det = ax * by - bx * ay;
  if (!det) return { x: 0, y: 0 };
  const mx = camera.w / 2 - o.x, my = camera.h / 2 - o.y;
  const x = (mx * by - bx * my) / det, z = (ax * my - mx * ay) / det;
  const cx = Math.min(r, Math.max(l, x)), cz = Math.min(t, Math.max(b, z));
  if (cx === x && cz === z) return { x: 0, y: 0 };
  const edge = camera.project([cx, 0, cz]);
  return { x: camera.w / 2 - edge.x, y: camera.h / 2 - edge.y };
}

/** Builds the camera and, when the pan has left the area, moves the pan back and builds it again. */
export function keepPanOver<C extends PanCamera>(bounds: Bounds4, pan: { x: number; y: number }, build: () => C, free = false): C {
  const view = build();
  if (free) return view;
  const back = panBackInside(view, bounds);
  if (!back.x && !back.y) return view;
  pan.x += back.x;
  pan.y += back.y;
  return build();
}
