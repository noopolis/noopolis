// A real roof's regions carried to its footprint's walls: the bake snaps their corners to whole steps, so a region the
// fit took up to a wall may stop short of it or cut off a jog in it.
import { inRegion, REGION_STEP, shoelace, type RoofModel } from "./city-map-roof-model.ts";
import type { Point2 } from "./street-path-types.ts";

/** A roof read up to its footprint's walls. Region corners snap to whole REGION_STEPs, so a region the fit took up to
 *  a wall may stop up to a step short of it or cut off a jog in it, and the wall would read the base or the roof beside
 *  it there: a low wall top under a high roof. Each corner that near a wall moves onto it (onto the footprint's corner
 *  where it is that near two walls), and the region takes in the footprint's corners that near it. */
export function meetWalls(model: RoofModel, rings: readonly (readonly Point2[])[]): RoofModel {
  const corners = rings.flat(), walls = rings.flatMap((ring) => ring.map((a, i) => [a, ring[(i + 1) % ring.length]!] as const));
  const gap = (p: Point2, q: Point2): number => Math.hypot(q[0] - p[0], q[1] - p[1]);
  const onto = (p: Point2): Point2 => {
    let best: Point2 = p, near = 0;
    for (const [a, b] of walls) {
      const ex = b[0] - a[0], ez = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ez) / (ex * ex + ez * ez || 1)));
      const q: Point2 = [a[0] + ex * t, a[1] + ez * t];
      if (gap(p, q) > REGION_STEP) continue;
      near++;
      if (best === p || gap(p, q) < gap(p, best)) best = q;
    }
    const corner = near > 1 ? corners.find((c) => gap(c, p) <= REGION_STEP * Math.SQRT2) : undefined;
    return corner ? [corner[0], corner[1]] : best;
  };
  const meet = (region: readonly Point2[]): Point2[] =>
    convexHull([...region.map(onto), ...corners.filter((c) => inRegion(region, c[0], c[1], REGION_STEP))]);
  // A region that snaps down to a line or a point covers nothing: drop its piece, as no region would read as the whole roof.
  const pieces = model.pieces.map((piece) => (piece.region ? { ...piece, region: meet(piece.region) } : piece));
  return { ...model, pieces: pieces.filter(({ region }) => !region || Math.abs(shoelace(region)) > 1e-6) };
}

// The convex hull of some points, counter-clockwise (Andrew's monotone chain).
function convexHull(points: readonly Point2[]): Point2[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: Point2, a: Point2, b: Point2): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: readonly Point2[]): Point2[] => {
    const out: Point2[] = [];
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2]!, out[out.length - 1]!, p) <= 1e-9) out.pop();
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(sorted), ...half([...sorted].reverse())];
}
