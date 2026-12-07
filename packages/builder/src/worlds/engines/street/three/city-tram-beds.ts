// The beds tram tracks lie in on the street: their width, and whether a point lies on one, so lane paint keeps off
// them as it does in the real streets.
import type { Point2 } from "../../../shared/layout/street-paths-graph.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { projectOnSegment } from "../layout/city-map-plane.ts";
import { drawnRailPoints, isTramTrack } from "../layout/city-rail-drawn.ts";
import { TRAM_BED_HALF } from "../layout/city-map-way-width.ts";

const CELL = 8;
const bedsCache = new WeakMap<CityMap, Map<number, [Point2, Point2][]>>();
const cellKey = (i: number, j: number): number => (i + 32768) * 65536 + (j + 32768);

/** Whether a point lies on a tram track's bed (bridges and all), within `margin` of its edge. */
export function onTramBed(map: CityMap, x: number, z: number, margin = 0): boolean {
  let cells = bedsCache.get(map);
  if (!cells) {
    cells = new Map();
    for (const rail of map.rails) {
      if (!isTramTrack(rail)) continue;
      const line = drawnRailPoints(map.rails, rail);
      for (let k = 0; k + 1 < line.length; k++) {
        const a = line[k]!, b = line[k + 1]!;
        for (let i = Math.floor((Math.min(a[0], b[0]) - TRAM_BED_HALF) / CELL); i <= Math.floor((Math.max(a[0], b[0]) + TRAM_BED_HALF) / CELL); i++)
          for (let j = Math.floor((Math.min(a[1], b[1]) - TRAM_BED_HALF) / CELL); j <= Math.floor((Math.max(a[1], b[1]) + TRAM_BED_HALF) / CELL); j++) {
            const list = cells.get(cellKey(i, j)) ?? [];
            list.push([a, b]);
            cells.set(cellKey(i, j), list);
          }
      }
    }
    bedsCache.set(map, cells);
  }
  return (cells.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL))) ?? [])
    .some(([a, b]) => projectOnSegment([x, z], a, b).distance < TRAM_BED_HALF + margin);
}
