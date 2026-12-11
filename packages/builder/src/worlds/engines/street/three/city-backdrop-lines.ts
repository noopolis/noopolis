// The linear solids of the Amsterdam backdrop: the elms (the bridges' parapets are city-bridge-parapets.ts), and the ribbon edges
// the ground (city-ground*.ts) and the street detail lay their strips along.
import { DECK_WIDTHS } from "../layout/city-map-way-width.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import type { WayKind } from "../layout/city-map-format.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { amsterdamElmColor } from "../layout/skin-amsterdam.ts";
import { parisPlaneTreeColor } from "../layout/skin-paris.ts";
import type { Point2, Point3 } from "../../../shared/layout/index.ts";
import type { TileSpan } from "../../../shared/three/index.ts";
import { hashOf, rgb, wallLight, type BackdropSink, type Rgb } from "./city-backdrop-sink.ts";
import { cityPalette } from "./city-palettes.ts";

export const backdropWayWidth = (kind: WayKind): number => DECK_WIDTHS[kind];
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
    if (city === "amsterdam") {
      drawElm(sink, x, z, groundY, seed, ELM_LEAVES[(seed >>> 4) % ELM_LEAVES.length]!, trunkColor);
      if (spans) spans.set(-(index + 1), [from, sink.floats / 6, 0, 0]);
      continue;
    }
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

// The elm's crown in rings from its underside to its crown: height over the trunk's top and width, as shares of its size.
const ELM_RINGS: readonly (readonly [number, number])[] = [[0.15, 0.66], [1.15, 1.06], [2.35, 0.74]];
// The farthest a crown reaches from its trunk and over the ground: inside what a house tile's box grows by for a
// tree (city-backdrop-index.ts) and what the ghosts clear (city-backdrop-ghosts.ts), as the plain crown keeps.
export const ELM_REACH = 1.95, ELM_TOP = 6.1;
const ELM_SIDES = 5;
// Summer elm leaves: olive greens with a warm cast, not the cool mint of a flat colour in shade.
const ELM_LEAVES = ["#4c6430", "#435d2b", "#566d36", "#3e5729", "#506734", "#48602f"].map(rgb);

// An Amsterdam elm: a tall bare trunk under a broad, rounded crown, its outline uneven from tree to tree, lit from above and
// darker underneath, as the rows along the canals stand. About as many triangles as the plain crown (34 to 30).
function drawElm(sink: BackdropSink, x: number, z: number, groundY: number, seed: number, crown: Rgb, trunk: Rgb): void {
  const size = 0.85 + (seed % 31) / 100, turn = (seed >>> 8) % 360 * Math.PI / 180, lean = ((seed >>> 3) % 9 - 4) * 0.04 * size;
  const trunkTop = groundY + 2.2 * size, r = 1.75 * size, t = 0.14 * size;
  const across = turn + Math.PI / 2, dx = Math.cos(across), dz = Math.sin(across);
  for (const side of [1, -1]) {
    const nx = -dz * side, nz = dx * side;
    sink.quad([x - dx * t, groundY, z - dz * t], [x + dx * t, groundY, z + dz * t], [x + dx * t * 0.6 + lean, trunkTop, z + dz * t * 0.6],
      [x - dx * t * 0.6 + lean, trunkTop, z - dz * t * 0.6], trunk, wallLight(nx, nz));
  }
  const cx = x + lean, wobble = (ring: number, i: number): number => 0.82 + ((seed >>> ((ring * ELM_SIDES + i) % 27)) % 7) * 0.06;
  const rings = ELM_RINGS.map(([up, wide], ring) => Array.from({ length: ELM_SIDES }, (_, i): Point3 => {
    const angle = turn + (i + ring * 0.5) * 2 * Math.PI / ELM_SIDES, w = Math.min(r * wide * wobble(ring, i), ELM_REACH - Math.abs(lean));
    return [cx + Math.cos(angle) * w, trunkTop + up * size * (0.92 + 0.08 * wobble(ring + 1, i)), z + Math.sin(angle) * w];
  }));
  const bottom: Point3 = [cx, trunkTop - 0.1 * size, z], top: Point3 = [cx, trunkTop + 3.05 * size, z];
  // Sunlit on top and toward the south, in shadow underneath: each vertex shaded by its height in the crown and its side.
  const shade = (p: Point3): number => {
    const up = (p[1] - bottom[1]) / (top[1] - bottom[1]);
    return 0.58 + 0.5 * up + 0.08 * ((p[2] - z) / r) + 0.05 * ((p[0] - cx) / r);
  };
  const tri = (a: Point3, b: Point3, c: Point3): void => {
    sink.vertex(a[0], a[1], a[2], crown, shade(a));
    sink.vertex(b[0], b[1], b[2], crown, shade(b));
    sink.vertex(c[0], c[1], c[2], crown, shade(c));
  };
  for (let i = 0; i < ELM_SIDES; i++) {
    const j = (i + 1) % ELM_SIDES;
    tri(bottom, rings[0]![j]!, rings[0]![i]!);
    for (let ring = 0; ring + 1 < rings.length; ring++) {
      const low = rings[ring]!, high = rings[ring + 1]!;
      tri(low[i]!, low[j]!, high[i]!);
      tri(low[j]!, high[j]!, high[i]!);
    }
    tri(rings[2]![i]!, rings[2]![j]!, top);
  }
}
