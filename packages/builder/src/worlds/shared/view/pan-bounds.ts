// Dragging stops where zooming stops: the point under the middle of the view stays inside the area the view may show
// (a neighbourhood's frame, or the whole city), so the map can never be dragged off into empty space.
import type { Bounds4, Point, SceneCamera, ScreenPoint } from "../layout/index.ts";

interface PanCamera extends Pick<SceneCamera, "w" | "h" | "panPlaneY"> {
  project(point: Point): Pick<ScreenPoint, "x" | "y">;
}

/** The point under the middle of the view on the horizontal plane through the focus. */
function planeMiddle(camera: PanCamera): [number, number] | undefined {
  // At a shallow tilt the ray through an upper floor can reach the ground far outside the map.
  const y = camera.panPlaneY ?? 0;
  const o = camera.project([0, y, 0]), ex = camera.project([1, y, 0]), ez = camera.project([0, y, 1]);
  const ax = ex.x - o.x, ay = ex.y - o.y, bx = ez.x - o.x, by = ez.y - o.y, det = ax * by - bx * ay;
  if (!det) return undefined;
  const mx = camera.w / 2 - o.x, my = camera.h / 2 - o.y;
  return [(mx * by - bx * my) / det, (ax * my - mx * ay) / det];
}

/** How far the pan must move so the point under the middle of the view stays inside the area; 0 when it is. */
export function panBackInside(camera: PanCamera, bounds: Bounds4): { x: number; y: number } {
  const [l, r, b, t] = bounds, middle = planeMiddle(camera);
  if (!middle) return { x: 0, y: 0 };
  const [x, z] = middle, cx = Math.min(r, Math.max(l, x)), cz = Math.min(t, Math.max(b, z));
  if (cx === x && cz === z) return { x: 0, y: 0 };
  const edge = camera.project([cx, camera.panPlaneY ?? 0, cz]);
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

/** The area grown just enough to take in a point. */
const reaching = ([l, r, b, t]: Bounds4, [x, z]: readonly [number, number]): Bounds4 =>
  [Math.min(l, x), Math.max(r, x), Math.min(b, z), Math.max(t, z)];

/**
 * keepPanOver that remembers: a free move (a camera flight) that ends with the middle of the view past the area leaves
 * the view where it is, held there and draggable only back toward the area, instead of snapping it in on the next frame.
 */
export function panKeeper(): typeof keepPanOver {
  let held: Bounds4 | undefined, wasFree = false;
  return (bounds, pan, build, free = false) => {
    if (free) { wasFree = true; return build(); }
    if (wasFree) {
      wasFree = false;
      const middle = planeMiddle(build());
      held = middle && reaching(bounds, middle);
    }
    const view = keepPanOver(held ?? bounds, pan, build);
    if (!held) return view;
    // The hold shrinks as the view comes back over the area, and ends once it is.
    const middle = planeMiddle(view), out = panBackInside(view, bounds);
    held = middle && (out.x || out.y) ? reaching(bounds, middle) : undefined;
    return view;
  };
}
