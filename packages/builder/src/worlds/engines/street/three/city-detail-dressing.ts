// What the street detail (city-detail.ts) draws of the map's buildings close by, in the tile of each one's middle:
// houseboats' waterline stripes, deck rails and fenders (city-houseboat-hull.ts) and the period gables, hoisting beams
// and chimneys of houses with a real roof (city-canal-gables.ts), and every real roof's ridge caps and eaves
// (city-roof-trim.ts). Each tile makes room for what it draws and records
// each building's vertices, so an opened building leaves them out.
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { canalDrop } from "../layout/city-canal-level.ts";
import { couldTop } from "../layout/city-map-fitted-roof.ts";
import { roofRange, roofRangeKept } from "../layout/city-map-roof-model.ts";
import type { CityMap, MapBuilding } from "../layout/city-map-data.ts";
import type { TileSpan } from "../../../shared/three/index.ts";
import { shellOf, type Shell } from "./city-backdrop-buildings.ts";
import type { BackdropIndex } from "./city-backdrop-index.ts";
import type { BackdropSink } from "./city-backdrop-sink.ts";
import { dressable, drawCanalHouse, GABLE_REACH, GABLE_RISE } from "./city-canal-gables.ts";
import type { DetailExtra } from "./city-detail.ts";
import { TILE } from "./city-detail-index.ts";
import { drawHullDetail, HULL_REACH } from "./city-houseboat-hull.ts";
import { drawChimneys } from "./city-roof-chimneys.ts";
import { roofTrimmer } from "./city-roof-trim.ts";
import { drawYardStructuresInSteps } from "./city-yards-draw.ts";
import { drawYardProps } from "./city-yards-props.ts";
import { drawAmsterdamStreetItems } from "./city-street-props.ts";
import { streetDataEnabled, streetTile } from "../layout/city-street-tiles.ts";

type Draw = (sink: BackdropSink, column: number, row: number, spans: Map<number, TileSpan>) => void;

function highestRoof(buildings: readonly MapBuilding[]): number {
  // Start with the tallest mapped building. Its fitted roof gives a lower bound for the skyline.
  let tallest: MapBuilding | undefined;
  for (const b of buildings)
    if (!b.hidden && b.roofModel && (!tallest || b.top > tallest.top)) tallest = b;
  if (!tallest?.roofModel) return -Infinity;
  let high = roofRange(tallest.roofModel, tallest.rings)[1];
  for (const b of buildings) {
    if (b !== tallest && !b.hidden && b.roofModel && (roofRangeKept(b.roofModel) || couldTop(b.roofModel, b.box, high)))
      high = Math.max(high, roofRange(b.roofModel, b.rings)[1]);
  }
  return high;
}

/** The detail's buildings' dressing over the backdrop's index, after the city's own (`first`), reaching down to `floor`. */
export function detailDressing(map: CityMap, index: BackdropIndex, floor: number, first?: Draw): DetailExtra {
  const hulls = canalDrop(map.city) > 0, kept = new Map<number, MapBuilding[]>();
  let bagHouseboats = index.hasBagHouseboats;
  const dressed = (b: MapBuilding): boolean => (hulls && b.use === "houseboat") || !!b.roofModel;
  const buildingsAt = (column: number, row: number): MapBuilding[] => {
    if (bagHouseboats !== index.hasBagHouseboats) { bagHouseboats = index.hasBagHouseboats; kept.clear(); }
    let list = kept.get(row * 65536 + column);
    if (!list) {
      const x0 = index.left + column * TILE, z0 = index.near + row * TILE, x1 = x0 + TILE, z1 = z0 + TILE;
      list = index.housesIn([x0, x1, z0, z1]).filter((b) => dressed(b) && b.centre[0] >= x0 && b.centre[0] < x1 && b.centre[1] >= z0 && b.centre[1] < z1);
      kept.set(row * 65536 + column, list);
    }
    return list;
  };
  const reach = Math.max(HULL_REACH, GABLE_REACH), high = highestRoof(map.buildings);
  return {
    floor,
    // Gables, chimneys and ridge caps stand over the real roofs.
    ...(Number.isFinite(high) && { ceiling: GROUND_Y + high + GABLE_RISE }),
    box(column, row) {
      const list = buildingsAt(column, row);
      const bBox = list.length ? [Math.min(...list.map((b) => b.box[0])) - reach, Math.max(...list.map((b) => b.box[1])) + reach,
        Math.min(...list.map((b) => b.box[2])) - reach, Math.max(...list.map((b) => b.box[3])) + reach] as const : null;
      const yBox = index.yardDetailBoxes.get(index.keyAt(TILE, column, row)) ?? null;
      if (!bBox) return yBox;
      if (!yBox) return bBox;
      return [Math.min(bBox[0], yBox[0]), Math.max(bBox[1], yBox[1]), Math.min(bBox[2], yBox[2]), Math.max(bBox[3], yBox[3])];
    },
    *drawInSteps(sink, column, row, spans) {
      first?.(sink, column, row, spans);
      const yardKey = index.keyAt(TILE, column, row);
      const divs = index.yardDividers.get(yardKey) ?? [], shrubs = index.yardShrubs.get(yardKey) ?? [];
      if (divs.length || shrubs.length) {
        yield* drawYardStructuresInSteps(sink, map, [], divs, shrubs);
        yield;
      }
      const props = index.yardProps.get(yardKey);
      if (props?.length) {
        drawYardProps(sink, map, props);
        yield;
      }
      if (streetDataEnabled(map.city)) {
        const st = streetTile(map.city, column, row);
        if (st) {
          drawAmsterdamStreetItems(
            sink,
            map,
            st?.houseboats ?? [],
            st?.boats ?? [],
            st?.cars ?? [],
            st?.bikes ?? [],
            st?.furniture ?? [],
          );
          yield;
        }
      }
      const detail = index.detail, list = buildingsAt(column, row), shell = (b: MapBuilding): Shell => shellOf(b, index.outlineOf(b), map.city);
      // The neighbours each real roof's walls are judged against.
      const near = list.some((b) => b.roofModel) ? index.housesIn([Math.min(...list.map((b) => b.box[0])) - 1, Math.max(...list.map((b) => b.box[1])) + 1,
        Math.min(...list.map((b) => b.box[2])) - 1, Math.max(...list.map((b) => b.box[3])) + 1]) : [];
      const trim = roofTrimmer(near.filter((b) => (b.rings[0]?.length ?? 0) >= 3).map(shell));
      let built = 0;
      for (const building of list) {
        const start = sink.floats / 6, own = shell(building);
        if (building.use === "houseboat") drawHullDetail(sink, building.rings[0]!, own.seed, map.city);
        else if (own.model) {
          if (detail && map.city === "amsterdam" && dressable(building)) drawCanalHouse(sink, detail, building, own.model, own.wall, own.seed);
          yield* trim(sink, own);
          if (building.cover) drawChimneys(sink, building, own.model);
        }
        if (start < sink.floats / 6) spans.set(building.index, [start, sink.floats / 6, 0, 0]);
        if (++built % 16 === 0) yield;
      }
    },
    draw(sink, column, row, spans) {
      const steps = this.drawInSteps!(sink, column, row, spans);
      while (!steps.next().done) { /* finish */ }
    },
  };
}
