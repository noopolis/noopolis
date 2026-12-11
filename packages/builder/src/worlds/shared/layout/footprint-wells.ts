// Halls open through several storeys (OpenWell in place-frame.ts): a chamber under its galleries, an atrium. The
// floors above a well's own leave its rectangle open, show what stands in it below and keep a rail round its rim;
// every floor it spans walks round it. Pure geometry in the plan frame, about its origin.
import { citySolids, type MeshFace } from "./city-solids.ts";
import { clipRing, inFootprint, ringArea } from "./footprint-geometry.ts";
import type { Point2, Rect } from "./footprint-geometry.ts";
import { partsIn } from "./footprint-parts.ts";
import type { Bounds4 } from "./indoor-walk.ts";
import type { OpenWell, PlaceFrame } from "./place-frame.ts";
import type { Point3 } from "./interior-types.ts";

const FLOOR = "#cfc8b8", RAIL = "#59646c";

/** The wells a floor stands in, its own or one it opens over. */
export const wellsOn = (frame: PlaceFrame, index: number): OpenWell[] =>
  (frame.wells ?? []).filter((well) => index >= well.from && index <= well.to);

// The parts of a polygon outside a rectangle: the strips left and right of it, then behind and before it.
function outside(points: readonly Point2[], [l, r, n, f]: readonly number[]): Point2[][] {
  const boxes: Rect[] = [[-Infinity, l!, -Infinity, Infinity], [r!, Infinity, -Infinity, Infinity], [l!, r!, -Infinity, n!], [l!, r!, f!, Infinity]];
  return boxes.map((box) => clipRing(points, box)).filter((part) => part.length >= 3 && Math.abs(ringArea(part)) > 1e-6);
}

/** A floor's faces with the wells it opens over cut out of its level surfaces up to `top` (slab, hall, paving). */
export function openWells(faces: readonly MeshFace[], frame: PlaceFrame, index: number, top: number): MeshFace[] {
  const above = wellsOn(frame, index).filter((well) => index > well.from);
  if (!above.length) return [...faces];
  return above.reduce((out, { rect }) => cutFlat(out, rect, top), [...faces]);
}

/** The faces with a hole cut where they lie flat at or under `top` inside the rectangle: a floor opened for a well or
 * a stair. */
export function cutFlat(faces: readonly MeshFace[], rect: readonly number[], top: number): MeshFace[] {
  return faces.flatMap((face) => {
    const y = face.points[0]?.[1] ?? 0;
    if (y > top || face.points.some((p) => Math.abs((p[1] ?? 0) - y) > 1e-6)) return [face];
    const xs = face.points.map((p) => p[0] ?? 0), zs = face.points.map((p) => p[2] ?? 0);
    if (Math.max(...xs) <= rect[0]! || Math.min(...xs) >= rect[1]! || Math.max(...zs) <= rect[2]! || Math.min(...zs) >= rect[3]!) return [face];
    // A baked light per corner (room-light.ts) no longer fits the cut parts' corners: they take its mean.
    const shade = face.shade && face.shade.reduce((sum, v) => sum + v, 0) / face.shade.length;
    return outside(face.points.map((p): Point2 => [p[0] ?? 0, p[2] ?? 0]), rect)
      .map((part) => ({ ...face, points: part.map(([x, z]): Point3 => [x, y, z]), ...(shade !== undefined && { shade: part.map(() => shade) }) }));
  });
}

/** What a floor sees down the wells it opens over, `k` its interior scale: each well's floor and what stands on it at
 * their own height, and the rail round the rim. */
export function wellView(frame: PlaceFrame, index: number, k: number): MeshFace[] {
  const m = citySolids(), shown: MeshFace[] = [];
  for (const well of wellsOn(frame, index)) {
    if (index <= well.from) continue;
    const [l, r, n, f] = well.rect, drop = (frame.levels[well.from] ?? 0) - (frame.levels[index] ?? 0);
    for (const part of partsIn(frame, [l, r, n, f])) m.face(part.map(([x, z]) => [x, drop + .125 * k, z]), well.floor ?? FLOOR);
    for (const face of frame.fixtures?.[well.from]?.faces ?? []) {
      const cx = face.points.reduce((s, p) => s + (p[0] ?? 0), 0) / face.points.length;
      const cz = face.points.reduce((s, p) => s + (p[2] ?? 0), 0) / face.points.length;
      if (cx > l && cx < r && cz > n && cz < f) shown.push({ ...face, points: face.points.map((p) => [p[0] ?? 0, (p[1] ?? 0) + drop, p[2] ?? 0]) });
    }
    rail(m, frame, well, k);
  }
  return [...m.faces, ...shown];
}

// A steel rail along the rim, in posts and a handrail, where the rim stands inside the footprint.
function rail(m: ReturnType<typeof citySolids>, frame: PlaceFrame, well: OpenWell, k: number): void {
  const [l, r, n, f] = well.rect, color = well.rail ?? RAIL, step = .9 * k, h = .62 * k;
  const sides: [Point2, Point2][] = [[[l, n], [r, n]], [[r, n], [r, f]], [[r, f], [l, f]], [[l, f], [l, n]]];
  for (const [a, b] of sides) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]), count = Math.max(1, Math.round(length / step));
    const yaw = Math.atan2(b[1] - a[1], b[0] - a[0]);
    for (let i = 0; i < count; i++) {
      const t = (i + .5) / count, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
      if (!inFootprint([x, z], frame.rings)) continue;
      m.box(x, .12 * k, z, length / count + .01, .05 * k, .05 * k, color, yaw);
      m.box(x, .12 * k + h - .05 * k, z, length / count + .01, .05 * k, .07 * k, color, yaw);
      m.box(x - (b[0] - a[0]) / count / 2, .12 * k, z - (b[1] - a[1]) / count / 2, .04 * k, h, .04 * k, color);
    }
  }
}

/** The walk round the wells a floor stands in: their rims together a little out, held inside the hall's band. */
export function wellAisle(frame: PlaceFrame, index: number, k: number): Bounds4 | undefined {
  const wells = wellsOn(frame, index);
  if (!wells.length) return undefined;
  const [back, front] = frame.layout.hall, out = .35 * k, rects = wells.map((well) => well.rect);
  return [Math.min(...rects.map((rect) => rect[0])) - out, Math.max(...rects.map((rect) => rect[1])) + out,
    Math.max(Math.min(...rects.map((rect) => rect[2])) - out, back + .1), Math.min(Math.max(...rects.map((rect) => rect[3])) + out, front - .1)];
}
