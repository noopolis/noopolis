// Streets that lie on their hill. A street is drawn in flat pieces and so is the land under it, so where a slope bends
// between their corners the land could stand over the paving. A city that sets `terrain.streetStep` has both cut shorter
// there: the paving and walks (drapeInSteps), the kerbs beside them (drapedLine) and the land's own cells (streetCells).
import type { WorkSteps } from "../../../core/index.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import type { MapBox } from "../layout/city-map-buildings.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { partsFromGround, streetLine } from "../layout/city-map-terrain.ts";
import { findCityById } from "../layout/city-registry.ts";
import type { GroundSink, Point3 } from "./city-backdrop-sink.ts";

const streetStep = (map: CityMap): number | undefined => findCityById(map.city)?.definition.terrain?.streetStep;

/** Whether a city's gardens and squares are cut out of the land its tiles draw (city-ground-covers.ts). */
export const coversFollowLand = (map: CityMap): boolean => map.hasTerrain;

/** The points a street is drawn through: its own on flat ground, cut to follow the hill on a terrain map. */
export const drapedLine = (map: CityMap | undefined, line: readonly Point2[]): readonly Point2[] =>
  map?.hasTerrain ? streetLine(line, map.groundOffset, streetStep(map)) : line;

/** Splits the paving, walks and open ground a tile has drawn wherever the hill bends away from a flat piece, for a city
 *  that sets a street step. A bridge deck, which does not lie on the ground, stays as it is. */
export function* drapeInSteps(sink: GroundSink, layers: readonly number[], map: CityMap): WorkSteps<void> {
  const step = streetStep(map) ?? (map.hasTerrain ? 1.5 : undefined);
  if (!step) return;
  const over = (p: Point3): number => p[1] - map.groundOffset(p[0], p[2]);
  const apart = (a: Point3, b: Point3): number => Math.hypot(b[0] - a[0], b[2] - a[2]);
  const bent = (a: Point3, b: Point3): boolean =>
    apart(a, b) > step && partsFromGround([a[0], a[2]], [b[0], b[2]], map.groundOffset, 0.02);
  for (const layer of layers) {
    sink.carve(layer, (...corners) => {
      const lift = over(corners[0]);
      if (corners.some((p) => Math.abs(over(p) - lift) > 0.01)) return null;
      const out: Point3[][] = [];
      const split = (a: Point3, b: Point3, c: Point3): void => {
        if (!bent(a, b) && !bent(b, c) && !bent(c, a)) { out.push([a, b, c]); return; }
        // Always the longest side, so the pieces stay compact and the halving ends.
        const ab = apart(a, b), bc = apart(b, c), ca = apart(c, a);
        const [p, q, r] = ab >= bc && ab >= ca ? [a, b, c] : bc >= ca ? [b, c, a] : [c, a, b], x = (p[0] + q[0]) / 2, z = (p[2] + q[2]) / 2;
        const mid: Point3 = [x, lift + map.groundOffset(x, z), z];
        split(p, mid, r);
        split(mid, q, r);
      };
      split(...corners);
      return out.length > 1 ? out : null;
    });
    yield;
  }
}

/** A bridge deck's height over the ground's zero: its arch, but never under the bank it lands on. */
export const deckOffset = (map: CityMap, [x, z]: Point2, arch: number): number =>
  streetStep(map) ? Math.max(arch, map.groundOffset(x, z)) : arch;

// How finely each cell of a tile's land is cut for the streets at or beside it: 0 whole, 1 in half and 2 in quarters
// each way, as the hill bends there. Answers for the cells just outside the tile too, as the next tile would.
export function streetCells(map: CityMap, streets: (box: MapBox) => boolean, l: number, n: number, dx: number, dz: number,
  cols: number, rows: number, squares?: (box: MapBox) => boolean): ((col: number, row: number) => number) | undefined {
  if (!map.hasTerrain) return undefined;
  const width = cols + 2, levels = new Uint8Array(width * (rows + 2));
  const bends = (x: number, z: number, w: number, d: number, fit: number): boolean => {
    const corners: Point2[] = [[x, z], [x + w, z], [x + w, z + d], [x, z + d], [x, z], [x + w, z + d]];
    return corners.slice(1).some((c, i) => partsFromGround(corners[i]!, c, map.groundOffset, fit));
  };
  for (let row = -1; row <= rows; row++) {
    for (let col = -1; col <= cols; col++) {
      const x = l + col * dx, z = n + row * dz, w = dx / 2, d = dz / 2;
      const box: MapBox = [x - dx, x + 2 * dx, z - dz, z + 2 * dz];
      const onSquare = !!squares?.(box);
      if (!onSquare && !streets(box)) continue;
      const fit = onSquare ? 0.02 : 0.06;
      if (!bends(x, z, dx, dz, fit)) continue;
      const finer = bends(x, z, w, d, fit) || bends(x + w, z, w, d, fit) || bends(x, z + d, w, d, fit) || bends(x + w, z + d, w, d, fit);
      levels[(row + 1) * width + col + 1] = finer ? 2 : 1;
    }
  }
  return (col, row) => levels[(row + 1) * width + col + 1]!;
}
