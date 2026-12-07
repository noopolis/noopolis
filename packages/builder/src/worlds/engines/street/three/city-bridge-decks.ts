// The decks of a map's bridges: whether a point stands on one, so a bridge's parapet stops where another deck runs on
// beside it (a cycle path or footpath mapped as a bridge of its own, or the wide deck a bridge's area maps, a square
// built over the water) instead of standing in the middle.
import type { Point2 } from "../../../shared/layout/street-paths-graph.ts";
import type { CityMap, MapCover } from "../layout/city-map-data.ts";
import { WAY_BRIDGE, WAY_TUNNEL } from "../layout/city-map-format.ts";
import { projectOnSegment } from "../layout/city-map-plane.ts";
import { DECK_WIDTHS } from "../layout/city-map-way-width.ts";
import { insideRing } from "./city-junction-cores.ts";

const CELL = 8;
// How far inside a bridge area's outline a point must be to stand on its deck: its edge is where a parapet belongs.
const AREA_EDGE = 0.3;
const cellKey = (i: number, j: number): number => (i + 32768) * 65536 + (j + 32768);

interface Decks { ways: Map<number, [Point2, Point2, number][]>; areas: MapCover[]; water: { box: readonly number[]; rings: readonly Point2[][] }[] }
const decksCache = new WeakMap<CityMap, Decks>();

function decksOf(map: CityMap): Decks {
  let decks = decksCache.get(map);
  if (decks) return decks;
  decks = { ways: new Map(), areas: map.cover.filter((cover) => cover.kind === "bridge"), water: map.water.map((rings) => {
    const xs = (rings[0] ?? []).map((p) => p[0]), zs = (rings[0] ?? []).map((p) => p[1]);
    return { box: [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)], rings };
  }) };
  for (const way of map.ways) {
    if (!(way.flags & WAY_BRIDGE) || way.flags & WAY_TUNNEL) continue;
    const half = DECK_WIDTHS[way.kind] / 2;
    for (let k = 0; k + 1 < way.points.length; k++) {
      const a = way.points[k]!, b = way.points[k + 1]!;
      for (let i = Math.floor((Math.min(a[0], b[0]) - half) / CELL); i <= Math.floor((Math.max(a[0], b[0]) + half) / CELL); i++)
        for (let j = Math.floor((Math.min(a[1], b[1]) - half) / CELL); j <= Math.floor((Math.max(a[1], b[1]) + half) / CELL); j++) {
          const list = decks.ways.get(cellKey(i, j)) ?? [];
          list.push([a, b, half]);
          decks.ways.set(cellKey(i, j), list);
        }
    }
  }
  decksCache.set(map, decks);
  return decks;
}

/** Whether a point lies inside an area's rings: its outer ring, out of its holes. */
export const insideRings = (rings: readonly (readonly Point2[])[], x: number, z: number): boolean =>
  insideRing(rings[0] ?? [], x, z) && !rings.slice(1).some((hole) => insideRing(hole, x, z));

/** Whether a point lies over the map's water. */
export function overWater(map: CityMap, x: number, z: number): boolean {
  return decksOf(map).water.some(({ box: [l, r, n, f], rings }) => x >= l! && x <= r! && z >= n! && z <= f! && insideRings(rings, x, z));
}

/** Whether a point stands inside a mapped bridge area, clear of its outline. */
export function onBridgeArea(map: CityMap, x: number, z: number): boolean {
  return decksOf(map).areas.some(({ box: [l, r, n, f], rings }) => {
    if (x < l || x > r || z < n || z > f || !insideRings(rings, x, z)) return false;
    return rings.every((ring) => ring.every((a, i) => projectOnSegment([x, z], a, ring[(i + 1) % ring.length]!).distance > AREA_EDGE));
  });
}

/** Whether a point stands on any bridge's deck: a bridge way's or, clear of its outline, a bridge area's. */
export function onBridgeDeck(map: CityMap, x: number, z: number): boolean {
  const decks = decksOf(map);
  return (decks.ways.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []).some(([a, b, half]) => projectOnSegment([x, z], a, b).distance < half)
    || onBridgeArea(map, x, z);
}
