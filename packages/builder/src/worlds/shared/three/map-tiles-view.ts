// Where a view meets a map's tiles (map-tiles.ts): how near a tile's box comes to a perspective eye, if it is in view
// at all, and the ground a view can see between two heights, so a map of tens of thousands of tiles tests only those
// under the camera. No DOM and no three.js.
import { screenToPlane, type AxisView, type Vec3 } from "../layout/index.ts";
import type { StreetCarPlacement } from "./street-car-catalog.ts";

/** A tile's ground box: left, right, near and far. */
export type TileBox = readonly [left: number, right: number, near: number, far: number];

export interface TileProp {
  near: Float32Array;
  mid?: Float32Array;
  far: Float32Array;
  /** A slim rigid prop in the distance: a wider shape that never falls between two pixels. */
  distant?: Float32Array;
  at: readonly [number, number, number];
  scale: number;
  yaw: number;
  lengthScale?: number;
  widthScale?: number;
  /** A rigid model in its own units, which no wind bends as it does a tree-high prop, and the paint of its vertices that
   *  ask for one (a red below 0), so that every colour shares them. */
  ink?: readonly [number, number, number];
  roll?: number;
  /** Optional rigid or floating non-uniform [lengthScale, widthScale] without tree wind sway. */
  rigid?: boolean;
  /** Potted plants: by night they take as little light as the crowns of the trees. */
  plant?: boolean;
  bob?: boolean;
  /** The finished car that stands here near the eye (street-car-layer.ts), in place of this plain one. */
  car?: StreetCarPlacement;
  /** Optional owning map building index; hidden when that building opens in a cutaway or ghosts. */
  building?: number;
  /** The minute after midnight, or past it the next day, from which it is put away on a winter's evening. */
  closes?: number;
  /** Drawn in the Detailed look only, or in all looks but that one. */
  look?: "detailed" | "plain";
  // Rigid masonry follows the local ground plane. Length and height scale independently.
  masonry?: { length: number; riseX: number; riseZ: number; heightScale?: number; keepFar?: boolean };
  provenance?: {
    source: string;
    status: "excavated" | "reconstructed" | "guessed";
    catalogue?: { id: string; status: string };
    references?: readonly string[];
  };
}

/** A linear projection reaches its extremes at the corners selected by the
 * signs of the axis. Keep the same dot products as the corner walk, so ties
 * still break in tile order at the edge of a level. */
function extreme(axis: AxisView["right"], box: TileBox, floor: number, ceiling: number, max: boolean): number {
  return ((axis[0] >= 0) === max ? box[1] : box[0]) * axis[0]
    + ((axis[1] >= 0) === max ? ceiling : floor) * axis[1]
    + ((axis[2] >= 0) === max ? box[3] : box[2]) * axis[2];
}

export function parallelDistance(view: AxisView, box: TileBox, floor: number, ceiling: number, sort: boolean): number | undefined {
  const { right, down, scale, ox, oy, w, h } = view;
  const x0 = ox + extreme(right, box, floor, ceiling, false) * scale;
  if (x0 > w) return undefined;
  const x1 = ox + extreme(right, box, floor, ceiling, true) * scale;
  if (x1 < 0) return undefined;
  const y0 = oy + extreme(down, box, floor, ceiling, false) * scale;
  if (y0 > h) return undefined;
  const y1 = oy + extreme(down, box, floor, ceiling, true) * scale;
  if (y1 < 0) return undefined;
  return sort ? Math.hypot((x0 + x1) / 2 - w / 2, (y0 + y1) / 2 - h / 2) : 0;
}

/** Test the most favourable corner for each plane. A plane can only reject
 * the box if even that corner is outside. Return the nearest depth for LOD. */
export function eyeTileDistance(view: AxisView, box: TileBox, floor: number, ceiling: number): number | undefined {
  const { eye, focal, near, far } = view.perspective!;
  const { right: r, down: d, front: f } = view;
  const ex = eye[0] ?? 0, ey = eye[1] ?? 0, ez = eye[2] ?? 0;
  const x = box[0] - ex, u = box[1] - ex, y = floor - ey, v = ceiling - ey;
  const z = box[2] - ez, w = box[3] - ez;
  const fx = f[0], fy = f[1], fz = f[2];
  const nearest = -((fx > 0 ? u : x)*fx + (fy > 0 ? v : y)*fy + (fz > 0 ? w : z)*fz);
  if (nearest > far || -((fx > 0 ? x : u)*fx + (fy > 0 ? y : v)*fy + (fz > 0 ? z : w)*fz) < near) return undefined;
  const rx = view.w / (2 * focal), ry = view.h / (2 * focal);
  for (let side = 0; side < 4; side++) {
    const axis = side < 2 ? r : d, slope = (side < 2 ? rx : ry) * (side & 1 ? -1 : 1);
    const positive = slope > 0;
    const a = (axis[0] > slope*fx) === positive ? u : x;
    const b = (axis[1] > slope*fy) === positive ? v : y;
    const c = (axis[2] > slope*fz) === positive ? w : z;
    const limit = slope * (a*fx + b*fy + c*fz);
    const p = a*axis[0] + b*axis[1] + c*axis[2];
    if (positive ? p < limit : p > limit) return undefined;
  }
  return Math.max(near, nearest);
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

// A street camera used to visit every grid slot, even empty ones. Cache
// short runs in row order, including all overhangs in their union. Reject
// whole runs before testing individual tiles. Rebuild when boxes change.
interface Slot { key: number; box: TileBox }
interface Run { box: TileBox; slots: Slot[] }
export class EyeTiles {
  private readonly runs: Run[] = [];

  constructor(start: number, columns: number, rows: number, get: (key: number) => TileBox | null) {
    for (let row = 0; row < rows; row++) for (let col = 0; col < columns; col += 16) {
      const slots: Slot[] = [];
      let x = Infinity, z = Infinity, u = -Infinity, v = -Infinity;
      for (let c = col; c < Math.min(columns, col + 16); c++) {
        const key = start + row * columns + c, box = get(key);
        if (!box) continue;
        slots.push({ key, box });
        x = Math.min(x, box[0]); u = Math.max(u, box[1]);
        z = Math.min(z, box[2]); v = Math.max(v, box[3]);
      }
      if (slots.length) this.runs.push({ box: [x, u, z, v], slots });
    }
  }

  visible(view: AxisView, floor: number, ceiling: number, from: number): number[] {
    const found: [number, number][] = [];
    for (const run of this.runs) {
      const near = eyeTileDistance(view, run.box, floor, ceiling);
      if (near === undefined || eyeScale(view, near) < from) continue;
      for (const { key, box } of run.slots) {
        const distance = eyeTileDistance(view, box, floor, ceiling);
        if (distance !== undefined && eyeScale(view, distance) >= from) found.push([key, distance]);
      }
    }
    return found.sort((a, b) => a[1] - b[1]).map(([key]) => key);
  }
}

export function visibleChildren(
  view: AxisView, parentCol: number, parentRow: number, ratio: number, columns: number, rows: number,
  start: number, floor: number, ceiling: number, boxOf: (key: number) => TileBox | null,
): number[] {
  const found: number[] = [];
  for (let r = parentRow * ratio, re = Math.min(rows, r + ratio); r < re; r++)
    for (let c = parentCol * ratio, ce = Math.min(columns, c + ratio); c < ce; c++) {
      const key = start + r * columns + c, box = boxOf(key);
      if (box && eyeTileDistance(view, box, floor, ceiling) !== undefined) found.push(key);
    }
  return found;
}

// The region of receivers used both to fit the shadow map and to find buildings outside the camera.
export function shadowRegion(view: AxisView, ceiling: number, reach = Infinity) {
  let [cx0, , cz0] = screenToPlane(view, view.w * 0.5, view.h * 0.5, 0);
  const maxRadius = Math.min(reach * 1.4, (Math.max(view.w, view.h) / Math.max(view.scale, 0.01)) * 1.6);
  // At street level a ray above the horizon reaches the far plane. Fit around
  // the visible street ahead so nearby buildings and trees still cast shadows.
  const eye = view.perspective?.eye;
  if (eye && (eye[1] ?? 0) < ceiling) {
    const x = eye[0] ?? 0, z = eye[2] ?? 0;
    const dx = cx0 - x, dz = cz0 - z, distance = Math.hypot(dx, dz);
    if (distance > maxRadius * .4) {
      cx0 = x + dx * maxRadius * .4 / distance;
      cz0 = z + dz * maxRadius * .4 / distance;
    }
  }
  return { cx0, cz0, maxRadius };
}

// Sweep the receiver region toward the sun as far as a roof can stand and still shade it.
// Express this strip as a plan view so it uses the usual grid lookup and tile overhangs.
export function casterView(view: AxisView, [x, y, z]: Vec3, floor: number, ceiling: number): AxisView {
  const { cx0, cz0, maxRadius: r } = shadowRegion(view, ceiling);
  const flat = Math.hypot(x, z), dx = flat ? x / flat : 0, dz = flat ? z / flat : 1;
  const length = (ceiling - floor) * flat / Math.max(.11, y);
  return {
    right: [dz, 0, -dx], down: [dx, 0, dz], front: [0, 1, 0], scale: 1,
    ox: r - cx0 * dz + cz0 * dx, oy: r - cx0 * dx - cz0 * dz, w: 2 * r, h: 2 * r + length,
  };
}

// The strip uses the city's highest roof. Reject a shorter tile if even its longest shadow
// misses the camera. The depth pass tests the actual triangles, including gaps between houses.
export function castsIntoView(view: AxisView, sun: Vec3, box: TileBox, floor: number, top: number): boolean {
  if (top <= floor) return false;
  const reach = (top - floor) / Math.max(.11, sun[1]), x = reach * sun[0], z = reach * sun[2];
  const swept: TileBox = [box[0] - Math.max(0, x), box[1] - Math.min(0, x),
    box[2] - Math.max(0, z), box[3] - Math.min(0, z)];
  return (view.perspective ? eyeTileDistance(view, swept, floor, top) : parallelDistance(view, swept, floor, top, false)) !== undefined;
}

/** Interleaves per-level nearest-first tile lists by proximity rank so center ground and blocks build together. */
export function interleaveLevels(byLevel: readonly (readonly number[])[]): number[] {
  let max = 0;
  for (const list of byLevel) if (list.length > max) max = list.length;
  const out: number[] = [], seen = new Set<number>();
  for (let rank = 0; rank < max; rank++) {
    for (const list of byLevel) {
      if (rank >= list.length) continue;
      const key = list[rank]!;
      if (!seen.has(key)) { seen.add(key); out.push(key); }
    }
  }
  return out;
}

/** Orders build priority bands so in-progress builds resume within their band without starving missing coarse coverage. */
export function orderedBuildQueue(bands: readonly (readonly number[])[], building: (key: number) => boolean): number[] {
  const out: number[] = [], seen = new Set<number>();
  for (const band of bands) {
    const active: number[] = [], fresh: number[] = [];
    for (const key of band) {
      if (seen.has(key)) continue;
      seen.add(key);
      (building(key) ? active : fresh).push(key);
    }
    out.push(...active, ...fresh);
  }
  return out;
}

/** Tracks the ground point at screen center and predicts one coarse step ahead during rapid camera travel. */
export function velocityTarget(prev: readonly [number, number] | null, view: AxisView): { focus: readonly [number, number]; ahead: readonly [number, number] | null } {
  const [x, , z] = screenToPlane(view, view.w / 2, view.h / 2, 0);
  if (!Number.isFinite(x) || !Number.isFinite(z)) return { focus: prev ?? [0, 0], ahead: null };
  const focus: readonly [number, number] = [x, z];
  if (!prev) return { focus, ahead: null };
  const dx = x - prev[0], dz = z - prev[1], dist = Math.hypot(dx, dz);
  if (dist < 24 || dist > 2400) return { focus, ahead: null };
  const reach = Math.min(192, dist * 1.5) / dist;
  return { focus, ahead: [x + dx * reach, z + dz * reach] };
}

/** Tile keys of one grid level intersecting the square `[x - pad, x + pad] x [z - pad, z + pad]`. */
export function keysAround(base: number, left: number, near: number, size: number, columns: number, rows: number, x: number, z: number, pad: number): number[] {
  const c0 = Math.max(0, Math.floor((x - pad - left) / size)), c1 = Math.min(columns - 1, Math.floor((x + pad - left) / size));
  const r0 = Math.max(0, Math.floor((z - pad - near) / size)), r1 = Math.min(rows - 1, Math.floor((z + pad - near) / size));
  const out: number[] = [];
  for (let j = r0; j <= r1; j++) for (let i = c0; i <= c1; i++) out.push(base + j * columns + i);
  return out;
}

const FOOTPRINT_TILES = 4096;

/** Keys of a grid level whose box lands on a parallel view, nearest the middle first. */
export function parallelVisible(
  view: AxisView, base: number, left: number, near: number, size: number, columns: number, rows: number,
  floor: number, ceiling: number, boxOf: (key: number) => TileBox | null,
): number[] {
  const found: [number, number][] = [];
  const seen = columns * rows > FOOTPRINT_TILES ? viewFootprint(view, floor, ceiling) : null;
  const span = (low: number, high: number, origin: number, count: number): [number, number] => [
    Math.max(0, Math.floor((low - origin) / size) - 1), Math.min(count - 1, Math.floor((high - origin) / size) + 1)];
  const [c0, c1] = seen ? span(seen[0], seen[1], left, columns) : [0, columns - 1];
  const [r0, r1] = seen ? span(seen[2], seen[3], near, rows) : [0, rows - 1];
  for (let row = r0; row <= r1; row++)
    for (let column = c0; column <= c1; column++) {
      const key = base + row * columns + column, box = boxOf(key);
      if (!box) continue;
      const distance = parallelDistance(view, box, floor, ceiling, true);
      if (distance !== undefined) found.push([key, distance]);
    }
  return found.sort((a, b) => a[1] - b[1]).map(([key]) => key);
}
