// The decks of a map's bridges: whether a point stands on one, so a bridge's parapet stops where another deck runs on
// beside it (a cycle path or footpath mapped as a bridge of its own, or the wide deck a bridge's area maps, a square
// built over the water) instead of standing in the middle.
import { boxCells, ringsHold, type Point2 } from "../../../shared/layout/index.ts";
import type { CityMap, MapCover } from "../layout/city-map-data.ts";
import { WAY_BRIDGE, WAY_TUNNEL } from "../layout/city-map-format.ts";
import { projectOnSegment } from "../layout/city-map-plane.ts";
import { DECK_WIDTHS } from "../layout/city-map-way-width.ts";

const CELL = 8;
// The cell side bridge areas are filed by.
const AREA_CELL = 32;
// How far inside a bridge area's outline a point must be to stand on its deck: its edge is where a parapet belongs.
const AREA_EDGE = 0.3;
const cellKey = (i: number, j: number): number => (i + 32768) * 65536 + (j + 32768);

interface Decks { ways: Map<number, [Point2, Point2, number][]>; areas: (x: number, z: number) => readonly MapCover[] }
const decksCache = new WeakMap<CityMap, Decks>();

function decksOf(map: CityMap): Decks {
  let decks = decksCache.get(map);
  if (decks) return decks;
  decks = { ways: new Map(), areas: boxCells(map.cover.filter((cover) => cover.kind === "bridge"), (cover) => cover.box, AREA_CELL) };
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

/** Whether a point stands inside a mapped bridge area, clear of its outline. */
export function onBridgeArea(map: CityMap, x: number, z: number): boolean {
  return decksOf(map).areas(x, z).some(({ box: [l, r, n, f], rings }) => {
    if (x < l || x > r || z < n || z > f || !ringsHold(rings, x, z)) return false;
    return rings.every((ring) => ring.every((a, i) => projectOnSegment([x, z], a, ring[(i + 1) % ring.length]!).distance > AREA_EDGE));
  });
}

/** Whether a point stands on any bridge's deck: a bridge way's or, clear of its outline, a bridge area's. */
export function onBridgeDeck(map: CityMap, x: number, z: number): boolean {
  const decks = decksOf(map);
  return (decks.ways.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []).some(([a, b, half]) => projectOnSegment([x, z], a, b).distance < half)
    || onBridgeArea(map, x, z);
}
