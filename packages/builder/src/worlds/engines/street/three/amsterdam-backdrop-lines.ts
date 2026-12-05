// The linear parts of the Amsterdam backdrop: streets and paths as flat ribbons, bridges with their parapets,
// rails on their bed, the dark quay edge along every canal, and the elms.
import { BRIDGE_Y, GROUND_Y, RAIL_Y, WATER_Y, WAY_Y } from "../layout/amsterdam-map-levels.ts";
import { WAY_BRIDGE, WAY_TUNNEL, type WayKind } from "../layout/amsterdam-map-format.ts";
import type { MapRail, MapRings, MapWay } from "../layout/amsterdam-map-data.ts";
import { amsterdamElmColor } from "../layout/skin-amsterdam.ts";
import type { Point2 } from "../../../shared/layout/street-paths-graph.ts";
import { hashOf, rgb, wallLight, type BackdropSink, type Rgb } from "./amsterdam-backdrop-sink.ts";

interface WayLook { width: number; color: Rgb; lift: number }
// Widths in units, and a small lift per kind so crossing kinds never fight for the same depth: the lowest sits at
// WAY_Y, the highest stays under RAIL_Y.
const WAY_LOOKS: Record<WayKind, WayLook> = {
  main: { width: 3.2, color: rgb("#57524e"), lift: 0 },
  busway: { width: 2.2, color: rgb("#5d5754"), lift: 1 },
  street: { width: 2.2, color: rgb("#8d6c5d"), lift: 2 },
  service: { width: 1.4, color: rgb("#83695c"), lift: 3 },
  pedestrian: { width: 2.4, color: rgb("#a08878"), lift: 4 },
  cycleway: { width: 0.9, color: rgb("#9a3f33"), lift: 5 },
  footway: { width: 0.9, color: rgb("#a7a096"), lift: 6 },
  steps: { width: 0.9, color: rgb("#8f8a82"), lift: 7 },
};
const LIFT = 0.0006;
// How wide the backdrop draws a kind of way, in units.
export const backdropWayWidth = (kind: WayKind): number => WAY_LOOKS[kind].width;
const PARAPET = rgb("#3a3230"), PARAPET_HEIGHT = 0.35, PARAPET_THICK = 0.12;
const QUAY = rgb("#2f3331"), QUAY_WIDTH = 0.4;
const RAIL_BED = rgb("#45403c"), RAIL_STEEL = rgb("#9fa3a6"), GAUGE = 0.3, STEEL = 0.07;
const TRUNK = rgb("#3b3029");

// Left and right edges of a ribbon of half width `half` around a line, shifted `offset` to the left, with mitred
// joins (bevel-limited) and, unless closed, ends pushed out by `cap`.
export function ribbonEdges(line: readonly Point2[], half: number, offset = 0, closed = false, cap = 0): [Point2[], Point2[]] {
  const points = line.filter((p, i) => i === 0 || p[0] !== line[i - 1]![0] || p[1] !== line[i - 1]![1]);
  if (closed && points.length > 2 && points[0]![0] === points.at(-1)![0] && points[0]![1] === points.at(-1)![1]) points.pop();
  const n = points.length, left: Point2[] = [], right: Point2[] = [];
  if (n < 2) return [left, right];
  const normal = (a: Point2, b: Point2): Point2 => {
    const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1;
    return [-dz / length, dx / length];
  };
  for (let i = 0; i < n; i++) {
    const p = points[i]!;
    const before = i > 0 ? points[i - 1] : closed ? points[n - 1] : undefined;
    const after = i < n - 1 ? points[i + 1] : closed ? points[0] : undefined;
    const nIn = before ? normal(before, p) : undefined, nOut = after ? normal(p, after) : undefined;
    let mx = (nIn?.[0] ?? 0) + (nOut?.[0] ?? 0), mz = (nIn?.[1] ?? 0) + (nOut?.[1] ?? 0);
    const ml = Math.hypot(mx, mz) || 1;
    mx /= ml;
    mz /= ml;
    const ref = nOut ?? nIn!;
    const scale = 1 / Math.max(0.5, mx * ref[0] + mz * ref[1]);
    let px = p[0], pz = p[1];
    if (!closed && cap && (i === 0 || i === n - 1)) {
      const sign = i === 0 ? 1 : -1;
      px += sign * ref[1] * cap;
      pz -= sign * ref[0] * cap;
    }
    left.push([px + mx * (offset + half) * scale, pz + mz * (offset + half) * scale]);
    right.push([px + mx * (offset - half) * scale, pz + mz * (offset - half) * scale]);
  }
  if (closed) {
    left.push(left[0]!);
    right.push(right[0]!);
  }
  return [left, right];
}

// A flat strip between two edges, at a height per point.
function strip(sink: BackdropSink, left: readonly Point2[], right: readonly Point2[], heights: readonly number[], color: Rgb): void {
  for (let i = 0; i + 1 < left.length; i++) {
    const a = left[i]!, b = left[i + 1]!, c = right[i + 1]!, d = right[i]!;
    const ya = heights[i] ?? heights[0]!, yb = heights[i + 1] ?? ya;
    sink.quad([a[0], ya, a[1]], [b[0], yb, b[1]], [c[0], yb, c[1]], [d[0], ya, d[1]], color);
  }
}

// Streets, paths and cycleways, skipping tunnels; bridges lie just over the street between low parapets.
export function drawWays(sink: BackdropSink, ways: readonly MapWay[]): void {
  const order = [...ways].sort((a, b) => WAY_LOOKS[a.kind].lift - WAY_LOOKS[b.kind].lift);
  for (const way of order) {
    if (way.flags & WAY_TUNNEL || way.points.length < 2) continue;
    const look = WAY_LOOKS[way.kind], y = WAY_Y + look.lift * LIFT, half = look.width / 2;
    if (way.flags & WAY_BRIDGE) {
      const [left, right] = ribbonEdges(way.points, half, 0, false, half);
      strip(sink, left, right, [BRIDGE_Y + look.lift * LIFT], look.color);
      for (const side of [1, -1]) parapet(sink, way.points, side * (half - PARAPET_THICK / 2));
    } else {
      const [left, right] = ribbonEdges(way.points, half, 0, false, half);
      strip(sink, left, right, [y], look.color);
    }
  }
}

// A low dark wall along one edge of a bridge deck: two faces and a cap.
function parapet(sink: BackdropSink, line: readonly Point2[], offset: number): void {
  const [left, right] = ribbonEdges(line, PARAPET_THICK / 2, offset), top = BRIDGE_Y + PARAPET_HEIGHT;
  for (const edge of [left, right])
    for (let i = 0; i + 1 < edge.length; i++) {
      const a = edge[i]!, b = edge[i + 1]!, dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1;
      sink.quad([a[0], BRIDGE_Y, a[1]], [b[0], BRIDGE_Y, b[1]], [b[0], top, b[1]], [a[0], top, a[1]], PARAPET,
        wallLight(Math.abs(dz) / length, Math.abs(dx) / length));
    }
  strip(sink, left, right, [top], PARAPET);
}

// Rail and tram lines as two steel rails on a dark bed; metro and tunnels stay underground.
export function drawRails(sink: BackdropSink, rails: readonly MapRail[]): void {
  for (const rail of rails) {
    if (rail.kind === "metro" || rail.flags & WAY_TUNNEL || rail.points.length < 2) continue;
    const points = rail.points, heights = [(rail.flags & WAY_BRIDGE ? BRIDGE_Y + 0.0045 : RAIL_Y)];
    const [left, right] = ribbonEdges(points, GAUGE + 0.25, 0, false, 0.2);
    strip(sink, left, right, heights, RAIL_BED);
    const steel = heights.map((h) => h + 0.003);
    for (const side of [GAUGE, -GAUGE]) {
      const [l, r] = ribbonEdges(points, STEEL / 2, side);
      strip(sink, l, r, steel, RAIL_STEEL);
    }
  }
}

const signedArea = (ring: readonly Point2[]): number => {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!, q = ring[(i + 1) % ring.length]!;
    area += p[0] * q[1] - q[0] * p[1];
  }
  return area / 2;
};

// A dark band on the water side of every bank, the shadow of the quay wall the canal sits under.
export function drawQuays(sink: BackdropSink, water: readonly MapRings[]): void {
  for (const rings of water)
    rings.forEach((ring, i) => {
      if (ring.length < 3) return;
      // The left of a ring with positive area is its inside; water is inside the outline and outside its islands.
      const inward = (signedArea(ring) > 0) === (i === 0) ? 1 : -1;
      const [left, right] = ribbonEdges(ring, QUAY_WIDTH / 2, inward * QUAY_WIDTH / 2, true);
      strip(sink, left, right, [WATER_Y + 0.001], QUAY);
    });
}

const CROWN_SIDES = 6;

// An elm: a short trunk and a low faceted crown, sized and tinted by its index in `trees`; `which` picks the ones drawn.
export function drawTrees(sink: BackdropSink, trees: readonly Point2[], which: readonly number[]): void {
  for (const index of which) {
    const [x, z] = trees[index]!;
    const seed = hashOf(index + 7919), size = 0.85 + (seed % 31) / 100, turn = (seed >>> 8) % 360 * Math.PI / 180;
    const crown = rgb(amsterdamElmColor(seed >>> 4)), r = 1.7 * size, t = 0.14;
    const trunkTop = GROUND_Y + 2.2 * size;
    for (let i = 0; i < 3; i++) {
      const s0 = turn + i * 2 * Math.PI / 3, s1 = s0 + 2 * Math.PI / 3, mid = (s0 + s1) / 2;
      const a: Point2 = [x + Math.cos(s0) * t, z + Math.sin(s0) * t], b: Point2 = [x + Math.cos(s1) * t, z + Math.sin(s1) * t];
      sink.quad([a[0], GROUND_Y, a[1]], [b[0], GROUND_Y, b[1]], [b[0], trunkTop, b[1]], [a[0], trunkTop, a[1]], TRUNK,
        wallLight(Math.cos(mid), Math.sin(mid)));
    }
    const bottom = trunkTop - 0.5 * size, low = trunkTop + 1.0 * size, high = trunkTop + 2.3 * size, top = trunkTop + 3.1 * size;
    const ring = (radius: number, y: number, shift: number): [number, number, number][] =>
      Array.from({ length: CROWN_SIDES }, (_, i) => {
        const angle = turn + (i + shift) * 2 * Math.PI / CROWN_SIDES;
        return [x + Math.cos(angle) * radius, y, z + Math.sin(angle) * radius];
      });
    const wide = ring(r, low, 0), narrow = ring(r * 0.62, high, 0.5);
    const facet = (i: number): number => {
      const angle = turn + (i + 0.5) * 2 * Math.PI / CROWN_SIDES;
      return wallLight(Math.cos(angle), Math.sin(angle));
    };
    for (let i = 0; i < CROWN_SIDES; i++) {
      const j = (i + 1) % CROWN_SIDES, light = facet(i);
      sink.triangle([x, bottom, z], wide[i]!, wide[j]!, crown, light * 0.78);
      sink.triangle(wide[i]!, wide[j]!, narrow[i]!, crown, light);
      sink.triangle(wide[j]!, narrow[i]!, narrow[j]!, crown, light * 1.04);
      sink.triangle(narrow[i]!, narrow[j]!, [x, top, z], crown, 1.12);
    }
  }
}
