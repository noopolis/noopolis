import type { CityStreetscape } from "@noopolis/model";
import { citySolids, illuminated, selfLit, type CitySolids, type Point2, type Point3 } from "../../../shared/layout/index.ts";
import { WALK_Y } from "../layout/city-map-levels.ts";
import { edgesOf, onEdge } from "../layout/city-landmark-kit.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import type { BackdropSink } from "./city-backdrop-sink.ts";
import { metroEntranceSpots } from "./city-berlin-detail.ts";
import type { DetailIndex, TileItems } from "./city-detail-index.ts";
import { appendFaces, seedAt, sodiumLamp } from "./city-detail-parts.ts";
import { newsstand } from "./city-porteno-signs.ts";

const charcoal = "#2c3336", yellow = "#f4be21", silver = "#969d9b";
const inTile = ([east, south]: Point2, [left, right, near, far]: TileItems["square"]) =>
  east >= left && east < right && south >= near && south < far;

export function boulevardLamp(mesh: CitySolids, [east, base, south]: Point3): void {
  const warm = sodiumLamp(east, south);
  mesh.box(east, base, south, .065, 3.14, .065, charcoal);
  mesh.box(east + .25, base + 3.08, south, .56, .06, .055, silver);
  mesh.box(east + .55, base + 3.08, south, .32, .07, .16, charcoal);
  mesh.box(east + .55, base + 3.035, south, .28, .045, .15, selfLit(warm ? "#ff9c36" : "#d5eaff"));
}

function subte(mesh: CitySolids, [east, south]: Point2, yaw: number) {
  const along = Math.cos(yaw), across = Math.sin(yaw);
  const local = (run: number, side: number): Point2 => [east + run * along - side * across, south + run * across + side * along];
  mesh.box(east, WALK_Y, south, 2.26, .025, 1, "#222427", yaw);
  for (const side of [-.5, .5]) {
    const [railEast, railSouth] = local(0, side);
    mesh.box(railEast, WALK_Y + .42, railSouth, 2.25, .045, .05, charcoal, yaw);
    for (let post = -1; post <= 1; post += .25) {
      const [postEast, postSouth] = local(post, side);
      mesh.box(postEast, WALK_Y, postSouth, .032, .42, .032, charcoal, yaw);
    }
    const [mastEast, mastSouth] = local(1.1, side);
    mesh.box(mastEast, WALK_Y, mastSouth, .055, 1.24, .055, charcoal, yaw);
  }
  const [signEast, signSouth] = local(1.1, 0);
  mesh.box(signEast, WALK_Y + 1.06, signSouth, .09, .26, 1.18, yellow, yaw);
  mesh.box(signEast, WALK_Y + 1.11, signSouth, .105, .13, .68, charcoal, yaw);
}

function colectivo(mesh: CitySolids, index: DetailIndex, at: Point2, sink: BackdropSink) {
  const road = index.nearestRoad(at[0], at[1], 6);
  if (!road) return;
  const [east, south] = road.foot, [along, across] = road.along;
  const side = Math.sign((at[1] - south) * along - (at[0] - east) * across) || 1;
  const offset = side * (index.groundHalf(road.line, east, south) + .43);
  const stopEast = east - across * offset, stopSouth = south + along * offset, yaw = Math.atan2(across, along);
  if (index.inBuilding(stopEast, stopSouth) || index.onCarriageway(stopEast, stopSouth, .12)) return;
  mesh.box(stopEast, WALK_Y, stopSouth, .045, 1.25, .045, charcoal, yaw);
  mesh.box(stopEast, WALK_Y + .73, stopSouth, .34, .51, .065, "#f5f2e7", yaw);
  mesh.box(stopEast, WALK_Y + 1.1, stopSouth, .36, .16, .08, yellow, yaw);
  for (const row of [.81, .92, 1.03]) mesh.box(stopEast, WALK_Y + row, stopSouth, .27, .034, .07, charcoal, yaw);
  if (index.ways[road.line]?.kind !== "main" || seedAt(...at) % 9) return;
  const centre: Point2 = [stopEast + along * 2.2 - across * side * .25, stopSouth + across * 2.2 + along * side * .25];
  if (index.onCarriageway(...centre, .55)) return;
  for (const run of [-.8, 0, .8]) for (const out of [-.5, .5])
    if (index.inBuilding(centre[0] + along * run - across * out, centre[1] + across * run + along * out)) return;
  newsstand(sink, centre, [-along * side, -across * side]);
}

const kiosks = new WeakMap<CityMap, CityMap["buildings"]>();

export function drawPortenoPavement(sink: BackdropSink, index: DetailIndex, items: TileItems, config: CityStreetscape): void {
  const mesh = citySolids(), map = index.map;
  if (config.metroEntrances) for (const spot of metroEntranceSpots(index, items)) subte(mesh, spot.at, spot.yaw);
  for (const stop of map.stops) if (stop.kind === "bus" && inTile(stop.at, items.square)) colectivo(mesh, index, stop.at, sink);
  if (!kiosks.has(map)) kiosks.set(map, map.buildings.filter(building =>
    !building.hidden && !!building.name && /\b(?:kio|quio)s[ck]o\b/i.test(building.name)));
  for (const building of kiosks.get(map)!) {
    if (!inTile(building.centre, items.square)) continue;
    const edge = edgesOf(building.rings[0]!, 1).sort((left, right) => right.length - left.length)[0];
    if (!edge) continue;
    const [east, south] = onEdge(edge, edge.length / 2, .06);
    const yaw = Math.atan2(edge.u[1], edge.u[0]), width = Math.min(edge.length, 1.45);
    mesh.box(east, WALK_Y + .25, south, width, .63, .14, "#296045", yaw);
    mesh.box(east, WALK_Y + .88, south, width, .11, .38, yellow, yaw);
    mesh.box(east, WALK_Y + .39, south, width * .8, .38, .15, illuminated("#947547"), yaw);
  }
  if (mesh.faces.length) appendFaces(sink, mesh.faces);
}
