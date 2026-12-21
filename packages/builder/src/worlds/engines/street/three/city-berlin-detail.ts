// Berlin's pavement on the street detail tiles: Litfass columns on the corners of its streets, a U-Bahn entrance on
// the pavement either side of the road over each mapped metro station, and the monuments its streetscape places by a
// point (the Neptunbrunnen). Each is drawn by the one tile whose square holds it.
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { WALK_Y } from "../layout/city-map-levels.ts";
import { cityMonuments, cityStreetscape } from "../layout/city-streetscape.ts";
import { drawLitfassColumn, drawUBahnEntrance } from "../layout/berlin-street-props.ts";
import { monumentBuilders } from "../layout/city-monument-builders.ts";
import { citySolids, type CitySolids } from "../../../shared/layout/index.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import type { BackdropSink } from "./city-backdrop-sink.ts";
import { appendFaces, seedAt } from "./city-detail-parts.ts";
import { wayProfile } from "./city-detail-streets.ts";
import type { DetailIndex, TileItems } from "./city-detail-index.ts";

const METRE = 1 / CITY_UNIT;
// One corner in this many gets a column.
const LITFASS_EVERY = 5;

const inSquare = ([x, z]: Point2, [l, r, n, f]: TileItems["square"]): boolean => x >= l && x < r && z >= n && z < f;

/** Whether a city's streetscape asks for any of Berlin's pavement pieces. */
export function hasBerlinPavement(cityId: string): boolean {
  const s = cityStreetscape(cityId);
  return !!(s?.litfassColumns || s?.metroEntrances || s?.monuments?.length);
}

/** Draws the tile's Litfass columns, U-Bahn entrances and monuments. */
export function drawBerlinPavement(sink: BackdropSink, index: DetailIndex, items: TileItems): void {
  const cfg = cityStreetscape(index.map.city);
  if (!cfg) return;
  const m = citySolids();
  if (cfg.litfassColumns) litfassColumns(m, index, items);
  if (cfg.metroEntrances) metroEntrances(m, index, items);
  for (const { builder, at } of cityMonuments(index.map.city)) {
    const monument = monumentBuilders[builder];
    if (monument && inSquare(at, items.square)) monument.draw(m, [at[0], WALK_Y, at[1]], METRE);
  }
  if (m.faces.length) appendFaces(sink, m.faces);
}

/** Where the Litfass columns of a tile stand: at the start of street segments that leave a junction, set back on the
 *  pavement past the kerb's return, one corner in `LITFASS_EVERY` by a seed. */
export function litfassSpots(index: DetailIndex, items: TileItems): Point2[] {
  const found: Point2[] = [];
  for (const { line: n, segments } of items.ways) {
    const way = index.ways[n]!;
    if (way.kind !== "street" && way.kind !== "main") continue;
    const line = index.wayLines[n]!, half = wayProfile(way).half;
    for (const i of segments) {
      const a = line.points[i]!, b = line.points[i + 1]!, dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
      if (length < half + 4 || !index.meetsNear(a[0], a[1], 0.5)) continue;
      const seed = seedAt(a[0], a[1], n);
      if (seed % LITFASS_EVERY) continue;
      const side = seed & 8 ? 1 : -1, ux = dx / length, uz = dz / length;
      const at: Point2 = [a[0] + ux * (half + 2.2) - uz * side * (half + 0.75), a[1] + uz * (half + 2.2) + ux * side * (half + 0.75)];
      if (!inSquare(at, items.square) || index.inBuilding(at[0], at[1]) || index.nearQuay(at[0], at[1], 0.8)) continue;
      if (index.onCarriageway(at[0], at[1], 0.3) || index.nearestRoad(at[0], at[1], half * 0.5 + 0.35, n)) continue;
      if (found.some(([x, z]) => Math.hypot(x - at[0], z - at[1]) < 6)) continue;
      found.push(at);
    }
  }
  return found;
}

function litfassColumns(m: CitySolids, index: DetailIndex, items: TileItems): void {
  for (const at of litfassSpots(index, items)) drawLitfassColumn(m, [at[0], WALK_Y, at[1]], METRE, seedAt(at[0], at[1], 5));
}

/** The U-Bahn entrances of a tile: on the pavement either side of the road nearest each metro station, along it, or
 *  where no road is near (a pedestrian square such as Alexanderplatz), either side of the nearest footway. */
export function metroEntranceSpots(index: DetailIndex, items: TileItems): { at: Point2; yaw: number }[] {
  const found: { at: Point2; yaw: number }[] = [];
  for (const stop of index.map.stops) {
    if (stop.kind !== "metro") continue;
    const p = stop.at, road = index.nearestRoad(p[0], p[1], 14);
    const way = road ?? index.nearest(p[0], p[1], 14, (it) => it.ways, index.wayLines);
    if (!way) continue;
    const [ux, uz] = way.along, back = road ? index.groundHalf(road.line, road.foot[0], road.foot[1]) + 0.95 : 2.2;
    for (const side of [1, -1]) {
      const shift = side * 3, at: Point2 = [way.foot[0] + ux * shift - uz * side * back, way.foot[1] + uz * shift + ux * side * back];
      if (!inSquare(at, items.square) || index.inBuilding(at[0], at[1]) || index.onCarriageway(at[0], at[1], 0.6)) continue;
      found.push({ at, yaw: Math.atan2(uz, ux) });
    }
  }
  return found;
}

function metroEntrances(m: CitySolids, index: DetailIndex, items: TileItems): void {
  for (const { at, yaw } of metroEntranceSpots(index, items)) drawUBahnEntrance(m, [at[0], WALK_Y, at[1]], METRE, yaw);
}
