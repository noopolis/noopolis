// What the street detail (city-detail.ts) draws of the map's buildings close by, in the tile of each one's middle:
// houseboats' waterline stripes, deck rails and fenders (city-houseboat-hull.ts). Each tile makes room for what it
// draws and records each building's vertices, so an opened building leaves them out.
import { canalDrop } from "../layout/city-canal-level.ts";
import type { CityMap, MapBuilding } from "../layout/city-map-data.ts";
import type { TileSpan } from "../../../shared/three/index.ts";
import { shellOf } from "./city-backdrop-buildings.ts";
import type { BackdropIndex } from "./city-backdrop-index.ts";
import type { BackdropSink } from "./city-backdrop-sink.ts";
import type { DetailExtra } from "./city-detail.ts";
import { TILE } from "./city-detail-index.ts";
import { drawHullDetail, HULL_REACH } from "./city-houseboat-hull.ts";

type Draw = (sink: BackdropSink, column: number, row: number, spans: Map<number, TileSpan>) => void;

/** The detail's buildings' dressing over the backdrop's index, after the city's own (`first`), reaching down to `floor`. */
export function detailDressing(map: CityMap, index: BackdropIndex, floor: number, first?: Draw): DetailExtra {
  const hulls = canalDrop(map.city) > 0, kept = new Map<number, MapBuilding[]>();
  const dressed = (b: MapBuilding): boolean => hulls && b.use === "houseboat";
  const buildingsAt = (column: number, row: number): MapBuilding[] => {
    let list = kept.get(row * 65536 + column);
    if (!list) {
      const x0 = index.left + column * TILE, z0 = index.near + row * TILE, x1 = x0 + TILE, z1 = z0 + TILE;
      list = index.housesIn([x0, x1, z0, z1]).filter((b) => dressed(b) && b.centre[0] >= x0 && b.centre[0] < x1 && b.centre[1] >= z0 && b.centre[1] < z1);
      kept.set(row * 65536 + column, list);
    }
    return list;
  };
  const reach = HULL_REACH;
  return {
    floor,
    box(column, row) {
      const list = buildingsAt(column, row);
      return list.length ? [Math.min(...list.map((b) => b.box[0])) - reach, Math.max(...list.map((b) => b.box[1])) + reach,
        Math.min(...list.map((b) => b.box[2])) - reach, Math.max(...list.map((b) => b.box[3])) + reach] : null;
    },
    draw(sink, column, row, spans) {
      first?.(sink, column, row, spans);
      for (const building of buildingsAt(column, row)) {
        const start = sink.floats / 6;
        drawHullDetail(sink, building.rings[0]!, shellOf(building, index.outlineOf(building), map.city).seed, map.city);
        if (start < sink.floats / 6) spans.set(building.index, [start, sink.floats / 6, 0, 0]);
      }
    },
  };
}
