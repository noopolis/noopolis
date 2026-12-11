// Where a view meets a map's tiles (map-tiles.ts): how near a tile's box comes to a perspective eye, if it is in view
// at all, and the ground a view can see between two heights, so a map of tens of thousands of tiles tests only those
// under the camera. No DOM and no three.js.
import type { AxisView } from "../layout/index.ts";

/** A tile's ground box: left, right, near and far. */
export type TileBox = readonly [left: number, right: number, near: number, far: number];

export interface TileProp {
  near: Float32Array;
  far: Float32Array;
  at: readonly [number, number, number];
  scale: number;
  yaw: number;
  widthScale?: number;
}

/** The distance from a perspective eye to the nearest corner of a box between two heights, or undefined off view.
 * Plain numbers throughout: every tile in reach is asked each frame. */
export function eyeTileDistance(view: AxisView, box: TileBox, floor: number, ceiling: number): number | undefined {
  const { eye, focal, near, far } = view.perspective!;
  const { right, down, front } = view;
  const rx = view.w / (2 * focal), ry = view.h / (2 * focal);
  const ex = eye[0] ?? 0, ey = eye[1] ?? 0, ez = eye[2] ?? 0;
  const fx = front[0] ?? 0, fy = front[1] ?? 0, fz = front[2] ?? 0, rgx = right[0] ?? 0, rgy = right[1] ?? 0, rgz = right[2] ?? 0;
  const dx = down[0] ?? 0, dy = down[1] ?? 0, dz = down[2] ?? 0;
  // A bit per plane stays set while every corner so far lies beyond it: near, far, left, right, top, bottom.
  let outside = 63, nearest = Infinity;
  for (let corner = 0; corner < 8; corner++) {
    const x = (corner & 1 ? box[1] : box[0]) - ex, z = (corner & 2 ? box[3] : box[2]) - ez, y = (corner & 4 ? ceiling : floor) - ey;
    const depth = -(x * fx + y * fy + z * fz), px = x * rgx + y * rgy + z * rgz, py = x * dx + y * dy + z * dz;
    nearest = Math.min(nearest, Math.max(near, depth));
    outside &= (depth < near ? 1 : 0) | (depth > far ? 2 : 0) | (px < -rx * depth ? 4 : 0) | (px > rx * depth ? 8 : 0)
      | (py < -ry * depth ? 16 : 0) | (py > ry * depth ? 32 : 0);
  }
  return outside ? undefined : nearest;
}

/** The canvas pixels per unit a real eye's view has at a distance: what a level's zoom range is measured in there. */
export const eyeScale = (view: AxisView, distance: number): number => (view.perspective?.focal ?? view.scale) / Math.max(1e-6, distance);

/** The box of ground (left, right, near, far) a view can see between heights `floor` and `ceiling`, or null when the
 *  view gives no bound (an orthographic view looking flat along the ground). */
export function viewFootprint(view: AxisView, floor: number, ceiling: number): TileBox | null {
  const xs: number[] = [], zs: number[] = [];
  const corners: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]];
  if (view.perspective) {
    const { eye, focal, far } = view.perspective, { right, down, front } = view;
    const rx = view.w / (2 * focal), ry = view.h / (2 * focal), [ex = 0, ey = 0, ez = 0] = eye;
    xs.push(ex);
    zs.push(ez);
    for (const [u, v] of corners) {
      // A ray through the corner, one unit of depth per unit of t.
      const d = [0, 1, 2].map((k) => -(front[k] ?? 0) + (right[k] ?? 0) * u * rx + (down[k] ?? 0) * v * ry);
      for (const y of [floor, ceiling]) {
        const dy = d[1] ?? 0, t = Math.abs(dy) > 1e-9 ? (y - ey) / dy : -1, reach = t > 0 ? Math.min(t, far) : far;
        xs.push(ex + (d[0] ?? 0) * reach);
        zs.push(ez + (d[2] ?? 0) * reach);
      }
    }
  } else {
    const { right, down, scale, ox, oy, w, h } = view;
    const a = right[0] ?? 0, b = right[2] ?? 0, c = down[0] ?? 0, e = down[2] ?? 0, det = a * e - b * c;
    if (Math.abs(det) < 1e-6 || scale <= 0) return null;
    for (const [u, v] of corners) {
      const sx = (u + 1) / 2 * w, sy = (v + 1) / 2 * h;
      for (const y of [floor, ceiling]) {
        const p = (sx - ox) / scale - y * (right[1] ?? 0), q = (sy - oy) / scale - y * (down[1] ?? 0);
        xs.push((p * e - b * q) / det);
        zs.push((a * q - c * p) / det);
      }
    }
  }
  return [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
}
