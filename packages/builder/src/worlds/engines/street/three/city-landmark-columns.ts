// The fine columns of a landmark, drawn on tiles of their own, close to the eye only. The landmark's own model carries each
// column as a plain stand-in (ancient-column-style.ts), so the model stays light at block and city zoom; here the fine column
// (flutes, Attic base, carved capital) is built once per landmark and drawn over the stand-in in the tile that holds it.
import type { TileBox, TileData, TileLevel, TileSpan } from "../../../shared/three/index.ts";
import { citySolids } from "../../../shared/layout/index.ts";
import { buildingFinishes } from "../layout/ancient-finishes.ts";
import { collectFineColumns } from "../layout/ancient-column-style.ts";
import type { CityMap, MapBuilding } from "../layout/city-map-data.ts";
import { mapLandmark } from "../layout/city-map-landmarks.ts";
import { faceTriangles } from "./city-backdrop-landmarks.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";

interface FineColumn { x: number; z: number; triangles: Float32Array }

// How far past a landmark's box a column may stand (a portico's step, a capital's overhang), in units.
const REACH = 2;
// Canvas pixels per unit from which the level draws: with a street-level eye, columns within about 50 m (focal / from).
const FROM = 60;
const fine = new WeakMap<MapBuilding, FineColumn[]>();

function fineColumns(map: CityMap, whole: MapBuilding): FineColumn[] {
  let columns = fine.get(whole);
  if (!columns) {
    const palette = buildingFinishes(map.city, whole)?.palette, away = citySolids(), into = citySolids();
    away.finishes = palette;
    into.finishes = palette;
    const placed = collectFineColumns(into, () => mapLandmark(map, whole)?.draw(away, map, whole));
    fine.set(whole, columns = placed.map((c) => ({ x: c.x, z: c.z, triangles: faceTriangles(into.faces.slice(c.from, c.to)) })));
  }
  return columns;
}

/** A tile level over the map that draws the fine columns of its landmarks, in tiles of `size` units from (`left`, `near`). */
export function landmarkColumnLevel(map: CityMap, left: number, near: number, size: number, ceiling: number): TileLevel {
  const wholes = map.buildings.filter((b) => b.partOf === undefined && !b.hidden && mapLandmark(map, b));
  const reaching = (column: number, row: number): MapBuilding[] => {
    const x0 = left + column * size - REACH, z0 = near + row * size - REACH, x1 = x0 + size + 2 * REACH, z1 = z0 + size + 2 * REACH;
    return wholes.filter((b) => b.box[0] < x1 && b.box[1] > x0 && b.box[2] < z1 && b.box[3] > z0);
  };
  const inTile = (column: number, row: number, c: FineColumn): boolean => {
    const x0 = left + column * size, z0 = near + row * size;
    return c.x >= x0 && c.x < x0 + size && c.z >= z0 && c.z < z0 + size;
  };
  return {
    size, from: FROM, floor: GROUND_Y, ceiling,
    box(column, row): TileBox | null {
      const mine = reaching(column, row).flatMap((b) => fineColumns(map, b).filter((c) => inTile(column, row, c)));
      if (!mine.length) return null;
      const xs = mine.map((c) => c.x), zs = mine.map((c) => c.z);
      return [Math.min(...xs) - 1, Math.max(...xs) + 1, Math.min(...zs) - 1, Math.max(...zs) + 1];
    },
    build(column, row): TileData {
      const sink = new BackdropSink(1 << 14, map.city), spans = new Map<number, TileSpan>();
      for (const whole of reaching(column, row)) {
        const start = sink.floats / 6;
        for (const c of fineColumns(map, whole)) if (inTile(column, row, c)) sink.append(c.triangles);
        // The span goes under the index that draws the landmark, so a cutaway that opens it takes the columns with it.
        if (start < sink.floats / 6) spans.set(whole.parts?.length ? whole.parts[0]! : whole.index, [start, sink.floats / 6, 0, 0]);
      }
      return { flats: sink.result(), spans };
    },
  };
}
