// Where buses and trams drive beside their stops: stop furniture and waiting people keep out of there. A bus also goes
// through streets on foot, which no road clearance knows, and the tail of a long tram swings out in a bend.
import { CITY_UNIT } from "@noopolis/model";
import { VEHICLE_SIZES } from "../../../shared/layout/index.ts";
import { noteBusLines } from "./city-bus-lines.ts";
import type { CityMap } from "./city-map-data.ts";
import { traceTramCircuitOnRails } from "./city-tram-track.ts";
import { buildCourse, offsetPolyline, sliceLineSegments } from "./city-transit-hubs.ts";
import type { DecodedTransitEntrance, DecodedTransitLine } from "./city-transit-format.ts";
import { stitchCircuitPaths } from "./city-transit-stitch.ts";
import type { Point2 } from "./street-path-types.ts";

/** How far around a stop its furniture and waiting people may stand, and half a tram more. */
const EVERY = .75, LANE = 1.05, CELL = 16, REACH = 18.5;
/** More on each side for one that swings into a bend, and for trams that stand aside for each other at a last stop. */
const BEND = .1, SWING = .2, ASIDE = 1.5 / CITY_UNIT;

/** The passing vehicles near the stops of a network as plain numbers, five for each: place, heading, half length and width. */
export function vehiclesPassingStops(
  map: CityMap,
  network: { readonly lines: readonly DecodedTransitLine[]; readonly entrances?: readonly DecodedTransitEntrance[] | undefined },
  scale: number,
): number[] {
  const near = new Set<string>(), cell = (v: number): number => Math.floor(v / CELL);
  const surface = network.lines.filter((line) => !line.underground && (line.mode === "bus" || line.mode === "tram"));
  for (const { at: [x, z] } of [...surface.flatMap(({ stops }) => stops), ...network.entrances ?? []])
    for (let i = cell(x - REACH); i <= cell(x + REACH); i++) for (let k = cell(z - REACH); k <= cell(z + REACH); k++) near.add(`${i},${k}`);
  const out: number[] = [], seen = new Set<string>(), round = (n: number): number => Math.round(n * 1000) / 1000;
  const push = (x: number, z: number, h: number, long: number, wide: number): void => {
    const key = `${x},${z},${h},${long},${wide}`;
    if (!seen.has(key)) { seen.add(key); out.push(x, z, h, long, wide); }
  };
  const drive = (path: readonly (readonly number[])[], length: number, width: number, ends: readonly Point2[] = []): void => {
    const long = round(length / 2 / CITY_UNIT), wide = round(width / 2 / CITY_UNIT), before: number[] = [];
    let next = 0;
    for (let i = 0; i + 1 < path.length; i++) {
      const [, ax = 0, , az = 0, ah = 0] = path[i]!, [, bx = 0, , bz = 0, bh = 0] = path[i + 1]!, far = Math.hypot(bx - ax, bz - az);
      const turn = Math.atan2(Math.sin(bh - ah), Math.cos(bh - ah)), turned = Math.abs(turn) > 2.2 ? 0 : turn;
      for (; next < far; next += EVERY) {
        const x = round(ax + (bx - ax) * next / far), z = round(az + (bz - az) * next / far), h = round(ah + turned * next / far);
        const late = before.length > 2 ? before.shift()! : h, bends = Math.cos(h - late) < Math.cos(BEND) && Math.cos(h - late) > 0;
        before.push(h);
        if (!near.has(`${cell(x)},${cell(z)}`)) continue;
        const last = ends.some((end) => Math.hypot(end[0] - x, end[1] - z) < EVERY * 2);
        push(x, z, h, long, round(wide + (last ? ASIDE : bends ? SWING : 0)));
        // In a bend it still stands as it did a moment ago.
        if (bends) push(x, z, late, long, wide);
      }
      next -= far;
    }
  };
  const buses: Record<string, { mode: string; stops: { path: number[][] }[] }> = {};
  for (const line of surface) {
    const rails = line.mode === "tram" ? traceTramCircuitOnRails(map, line.points, line.stops) : null, segments = rails?.forward ?? sliceLineSegments(line.points, line.stops, .9);
    const back = rails?.reverse ?? segments.map((segment) => [...segment].reverse()).reverse();
    const paths = [...segments, ...back].map((segment: readonly Point2[]) => buildCourse(rails ? segment : offsetPolyline(segment, LANE * scale), 0));
    stitchCircuitPaths(paths);
    if (line.mode === "bus") buses[line.id] = { mode: "bus", stops: paths.map((path) => ({ path })) };
    else for (const path of paths) drive(path, VEHICLE_SIZES.tram.length, VEHICLE_SIZES.tram.width, [line.stops[0]!.at, line.stops[line.stops.length - 1]!.at]);
  }
  const { length, width } = VEHICLE_SIZES[surface.some(({ vehicleModel }) => vehicleModel === "double-decker-bus") ? "double-decker-bus" : "bus"];
  for (const path of noteBusLines(map, buses, { nodes: "0", links: "0", halves: "0" }, "right")) drive(path, length, width);
  return out;
}
