// The linear solids of the Amsterdam backdrop: the low parapets along every bridge and the elms, and the ribbon edges
// the ground (city-ground*.ts) and the street detail lay their strips along.
import { DECK_WIDTHS } from "../layout/city-map-way-width.ts";
import { BRIDGE_Y, GROUND_Y } from "../layout/city-map-levels.ts";
import { WAY_BRIDGE, WAY_TUNNEL, type WayKind } from "../layout/city-map-format.ts";
import type { CityMap, MapWay } from "../layout/city-map-data.ts";
import { bridgeOffset, subdivideLine } from "../layout/city-map-terrain.ts";
import { amsterdamElmColor } from "../layout/skin-amsterdam.ts";
import { parisPlaneTreeColor } from "../layout/skin-paris.ts";
import type { Point2 } from "../../../shared/layout/street-paths-graph.ts";
import type { TileSpan } from "../../../shared/three/map-tiles.ts";
import { hashOf, rgb, wallLight, type BackdropSink } from "./city-backdrop-sink.ts";
import { cityPalette } from "./city-palettes.ts";

export const backdropWayWidth = (kind: WayKind): number => DECK_WIDTHS[kind];
const PARAPET = rgb("#3a3230"), FLORENCE_PARAPET = rgb("#8c7d6b"), PARIS_PARAPET = rgb("#8f877b"), PARAPET_HEIGHT = 0.35, PARAPET_THICK = 0.12;
const TRUNK = rgb("#3b3029");
const FLORENCE_BROAD = ["#4f6e3f", "#5a7745", "#456238", "#637d4a"].map(rgb);
const FLORENCE_CYPRESS = ["#2d4732", "#355038", "#263e2b"].map(rgb);

// Left and right edges of a ribbon of half width `half` around a line, shifted `offset` to the left (one shift, or one
// per point of a line with no repeated points), with mitred joins (bevel-limited) and, unless closed, ends pushed out
// by `cap`.
export function ribbonEdges(line: readonly Point2[], half: number, offset: number | readonly number[] = 0, closed = false, cap = 0): [Point2[], Point2[]] {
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
    const shift = typeof offset === "number" ? offset : offset[i]!;
    left.push([px + mx * (shift + half) * scale, pz + mz * (shift + half) * scale]);
    right.push([px + mx * (shift - half) * scale, pz + mz * (shift - half) * scale]);
  }
  if (closed) {
    left.push(left[0]!);
    right.push(right[0]!);
  }
  return [left, right];
}

// The parapets of every bridge among the ways.
export function drawParapets(sink: BackdropSink, ways: readonly MapWay[], city = "amsterdam", map?: CityMap): void {
  const pal = cityPalette(city);
  const color = city === "florence" ? FLORENCE_PARAPET
    : city === "paris" ? PARIS_PARAPET
      : pal.customWallRoof || city === "tokyo" ? pal.parapet : PARAPET;
  for (const way of ways) {
    if (!(way.flags & WAY_BRIDGE) || way.flags & WAY_TUNNEL || way.points.length < 2) continue;
    const half = backdropWayWidth(way.kind) / 2;
    for (const side of [1, -1]) parapet(sink, way.points, side * (half - PARAPET_THICK / 2), color, map);
  }
}

// A low wall along one edge of a bridge deck: two faces and a cap.
function parapet(sink: BackdropSink, line: readonly Point2[], offset: number, color = PARAPET, map?: CityMap): void {
  const terrain = !!map?.hasTerrain;
  const pts = terrain ? subdivideLine(line, 6) : line;
  const [left, right] = ribbonEdges(pts, PARAPET_THICK / 2, offset);
  const start = pts[0]!, end = pts.at(-1)!, nSeg = Math.max(1, pts.length - 1);
  const baseAt = (i: number): number => BRIDGE_Y + (terrain && map ? 0.1 + bridgeOffset(start, end, i / nSeg, map.groundOffset, 0.55) : 0);
  for (const edge of [left, right])
    for (let i = 0; i + 1 < edge.length; i++) {
      const a = edge[i]!, b = edge[i + 1]!, dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1;
      const ya = baseAt(i), yb = baseAt(i + 1);
      sink.quad([a[0], ya, a[1]], [b[0], yb, b[1]], [b[0], yb + PARAPET_HEIGHT, b[1]], [a[0], ya + PARAPET_HEIGHT, a[1]], color,
        wallLight(Math.abs(dz) / length, Math.abs(dx) / length));
    }
  for (let i = 0; i + 1 < left.length; i++) {
    const a = left[i]!, b = left[i + 1]!, c = right[i + 1]!, d = right[i]!;
    const ta = baseAt(i) + PARAPET_HEIGHT, tb = baseAt(i + 1) + PARAPET_HEIGHT;
    sink.quad([a[0], ta, a[1]], [b[0], tb, b[1]], [c[0], tb, c[1]], [d[0], ta, d[1]], color);
  }
}

const CROWN_SIDES = 6;

// A tree: Amsterdam elms, Florence plane trees and cypresses, Paris planes, or Tokyo zelkova/ginkgo; `which` picks the ones drawn.
export function drawTrees(
  sink: BackdropSink,
  trees: readonly Point2[],
  which: readonly number[],
  city = "amsterdam",
  map?: CityMap,
  spans?: Map<number, TileSpan>,
): void {
  const florence = city === "florence", pal = cityPalette(city);
  const custom = pal.customWallRoof || city === "tokyo";
  const trunkColor = custom ? pal.trunk : TRUNK;
  for (const index of which) {
    const from = spans ? sink.floats / 6 : 0;
    const [x, z] = trees[index]!;
    const groundY = GROUND_Y + (map?.hasTerrain ? map.groundOffset(x, z) : 0);
    const seed = hashOf(index + 7919), size = 0.85 + (seed % 31) / 100, turn = (seed >>> 8) % 360 * Math.PI / 180;
    const med = pal.treeStyle === "mediterranean";
    const cypress = (florence || med) && (seed >>> 2) % 3 === 0;
    const crown = florence
      ? (cypress ? FLORENCE_CYPRESS[(seed >>> 4) % FLORENCE_CYPRESS.length]! : FLORENCE_BROAD[(seed >>> 4) % FLORENCE_BROAD.length]!)
      : custom ? (cypress && pal.cypressColor ? pal.cypressColor(seed >>> 4) : pal.treeColor(seed >>> 4))
        : city === "paris" ? rgb(parisPlaneTreeColor(seed >>> 4)) : rgb(amsterdamElmColor(seed >>> 4));
    const r = (cypress ? 0.65 : 1.7) * size, t = cypress ? 0.1 : 0.14;
    const trunkTop = groundY + (cypress ? 1.0 : 2.2) * size;
    for (let i = 0; i < 3; i++) {
      const s0 = turn + i * 2 * Math.PI / 3, s1 = s0 + 2 * Math.PI / 3, mid = (s0 + s1) / 2;
      const a: Point2 = [x + Math.cos(s0) * t, z + Math.sin(s0) * t], b: Point2 = [x + Math.cos(s1) * t, z + Math.sin(s1) * t];
      sink.quad([a[0], groundY, a[1]], [b[0], groundY, b[1]], [b[0], trunkTop, b[1]], [a[0], trunkTop, a[1]], trunkColor,
        wallLight(Math.cos(mid), Math.sin(mid)));
    }
    const bottom = trunkTop - (cypress ? 0.2 : 0.5) * size;
    const low = trunkTop + (cypress ? 1.2 : 1.0) * size;
    const high = trunkTop + (cypress ? 3.5 : 2.3) * size;
    const top = trunkTop + (cypress ? 5.2 : 3.1) * size;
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
    if (spans) spans.set(-(index + 1), [from, sink.floats / 6, 0, 0]);
  }
}
