// A real roof's regions carried to its footprint's walls: the bake snaps their corners to whole steps, so a region the
// fit took up to a wall may stop short of it, and two regions that met may open a seam between them.
import { FITTED_EDGE, inRegion, regionEdges, REGION_STEP, shoelace, type RoofModel } from "./city-map-roof-model.ts";
import type { Point2 } from "./street-path-types.ts";

/** Include footprint corners within a rounding step and close seams between regions.
 *  Keep the fitted corners: pulling them back onto a wall can cut a slope off inside it.
 *  The renderer clips each region to the actual footprint. */
export function meetWalls(model: RoofModel, rings: readonly (readonly Point2[])[]): RoofModel {
  const corners = rings.flat();
  const meet = (region: readonly Point2[]): Point2[] => {
    const hull = convexHull([...region, ...corners.filter(c => inRegion(region, c[0], c[1], REGION_STEP))]);
    if (hull.length < 3) return [...region];
    // Rounding can separate adjacent pieces by one step. Offset each edge by half
    // a step, limiting a sharp corner to the diagonal of a half grid cell.
    const edges = regionEdges(hull);
    return convexHull(hull.map(([x, z], i): Point2 => {
      const prev = (i + hull.length - 1) % hull.length * 4;
      const nx = edges[prev + 3]! + edges[i * 4 + 3]!, nz = -edges[prev + 2]! - edges[i * 4 + 2]!;
      const length = Math.hypot(nx, nz);
      const scale = length ? REGION_STEP / (length * Math.max(length, Math.SQRT2)) : 0;
      return [x + nx * scale, z + nz * scale];
    }));
  };
  // A region that snaps down to a line or a point covers nothing: drop its piece, as no region would read as the whole roof.
  const pieces = model.pieces.map((piece) => (piece.region ? { ...piece, region: meet(piece.region) } : piece));
  return { ...model, edgeSlack: FITTED_EDGE, pieces: pieces.filter(({ region }) => !region || Math.abs(shoelace(region)) > 1e-6) };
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
