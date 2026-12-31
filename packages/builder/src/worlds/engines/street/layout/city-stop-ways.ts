// Where buses and trams drive beside their stops: stop furniture and waiting people keep out of there. A bus also goes
// through streets on foot, which no road clearance knows, and a tram swings in bends or steps aside to pass another.
import { CITY_UNIT } from "@noopolis/model";
import { cityMapFiles } from "#city-maps";
import { metres, VEHICLE_SIZES } from "../../../shared/layout/index.ts";
import { noteBusLines } from "./city-bus-lines.ts";
import type { CityMap } from "./city-map-data.ts";
import { traceTramCircuitOnRails } from "./city-tram-track.ts";
import { packSessionTrafficRoad, type SessionTrafficRoadMeta } from "./city-traffic-codec.ts";
import { cityDriveSide, resolveCityTrafficProfile } from "./city-traffic-config.ts";
import { buildCourse, offsetPolyline, sliceLineSegments } from "./city-transit-hubs.ts";
import type { DecodedTransitEntrance, DecodedTransitLine } from "./city-transit-format.ts";
import { stitchCircuitPaths } from "./city-transit-stitch.ts";
import type { Point2 } from "./street-path-types.ts";

/** How far around a stop its furniture and waiting people may stand, and half a tram more. */
const EVERY = .75, LANE = 1.05, CELL = 16, REACH = 18.5;
/** Extra width for bends, terminus passing/swerve, and opposite-direction tram clearance (`street-bus-traffic.ts`). */
const BEND = .1, SWING = .2, SWERVE_YAW = .06;
/** In a bend the drawn heading trails the way by up to this far; it is noted in turns no wider than this. */
const TRAIL = EVERY * 3, TRAIL_TURN = .15;
/** Beside the middle of its street a car drives this far out and is this wide, as `sweptLaneClear` measures it. */
const CAR_ASIDE = .56, CAR_WIDE = metres(VEHICLE_SIZES.van.width) / 2 + .06, CAR_PIECE = 3;
const TURNAROUND = Array.from({ length: 11 }, (_, i) => (i + 1) / 12);
const TRAM_MAX_SHIFT = (1.48 + .18) / CITY_UNIT;
const TRAM_PASS_NEED = (VEHICLE_SIZES.tram.width + .34 + .12) / CITY_UNIT;
const TRAM_TERM_REACH = VEHICLE_SIZES.tram.length / 2 / CITY_UNIT + 2.6;
const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

interface TramPose { x: number; z: number; h: number; c: number; s: number; bends: boolean; late: number; term: boolean }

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
    const rx = round(x), rz = round(z), rh = round(h), rl = round(long), rw = round(wide);
    const key = `${rx},${rz},${rh},${rl},${rw}`;
    if (!seen.has(key)) { seen.add(key); out.push(rx, rz, rh, rl, rw); }
  };

  const pushTrailing = (x: number, z: number, h: number, late: number, long: number, wide: number): void => {
    const turn = wrapAngle(late - h), steps = Math.ceil(Math.abs(turn) / TRAIL_TURN);
    for (let n = 1; n <= steps; n++) push(x, z, wrapAngle(h + turn * n / steps), long, wide);
  };

  // Samples every segment including its endpoints and 180-degree terminal turnarounds so zero-length reversals are never skipped.
  const samplePath = (path: readonly (readonly number[])[], take: (x: number, z: number, h: number, bends: boolean, late: number) => void): void => {
    const before: { d: number; h: number }[] = [];
    let gone = 0, lastX = path[0]?.[1] ?? 0, lastZ = path[0]?.[3] ?? 0;
    const emit = (x: number, z: number, h: number): void => {
      gone += Math.hypot(x - lastX, z - lastZ); lastX = x; lastZ = z;
      // By distance, not by count: the poses of a driven line lie close together.
      while (before.length > 1 && before[1]!.d <= gone - TRAIL) before.shift();
      const late = before[0]?.h ?? h;
      const bends = Math.cos(h - late) < Math.cos(BEND) && Math.cos(h - late) > 0;
      before.push({ d: gone, h });
      take(x, z, h, bends, late);
    };
    for (let i = 0; i + 1 < path.length; i++) {
      const [, ax = 0, , az = 0, ah = 0] = path[i]!, [, bx = 0, , bz = 0, bh = 0] = path[i + 1]!;
      const far = Math.hypot(bx - ax, bz - az), rawTurn = wrapAngle(bh - ah);
      const rev = Math.abs(rawTurn) > 2.2, turned = rev ? rawTurn - Math.sign(rawTurn) * Math.PI : rawTurn;
      emit(ax, az, ah);
      if (rev) {
        before.length = 0;
        emit(ax, az, bh);
        // Between two frames it turns on the spot there: close enough that no stop fits between two of its places.
        for (const f of TURNAROUND) emit(ax + (bx - ax) * f, az + (bz - az) * f, wrapAngle(ah + rawTurn * f));
        before.length = 0;
      }
      if (far > 1e-4) {
        const steps = Math.max(1, Math.ceil(far / EVERY));
        for (let s = 1; s < steps; s++) {
          const f = s / steps;
          emit(ax + (bx - ax) * f, az + (bz - az) * f, wrapAngle(ah + turned * f));
        }
      }
      emit(bx, bz, bh);
    }
  };

  const tramLong = VEHICLE_SIZES.tram.length / 2 / CITY_UNIT, tramWide = VEHICLE_SIZES.tram.width / 2 / CITY_UNIT;
  const tramPoses: TramPose[] = [], tramGrid = new Map<string, TramPose[]>();
  const buses: Record<string, { mode: string; stops: { path: number[][] }[] }> = {};
  const busModels = new Map<string, string>();
  for (const line of surface) {
    const rails = line.mode === "tram" ? traceTramCircuitOnRails(map, line.points, line.stops) : null;
    const segments = rails?.forward ?? sliceLineSegments(line.points, line.stops, .9);
    const back = rails?.reverse ?? segments.map((segment) => [...segment].reverse()).reverse();
    const paths = [...segments, ...back].map((segment: readonly Point2[]) => buildCourse(rails ? segment : offsetPolyline(segment, LANE * scale), 0));
    stitchCircuitPaths(paths);
    if (line.mode === "bus") {
      buses[line.id] = { mode: "bus", stops: paths.map((path) => ({ path })) };
      busModels.set(line.id, line.vehicleModel);
    } else {
      const ends: Point2[] = [line.stops[0]!.at, line.stops[line.stops.length - 1]!.at];
      for (const path of paths) samplePath(path, (x, z, h, bends, late) => {
        if (!near.has(`${cell(x)},${cell(z)}`)) return;
        const term = ends.some((e) => Math.hypot(e[0] - x, e[1] - z) < TRAM_TERM_REACH);
        const pose: TramPose = { x, z, h, c: Math.cos(h), s: Math.sin(h), bends, late, term };
        tramPoses.push(pose);
        const k = `${cell(x)},${cell(z)}`;
        const list = tramGrid.get(k);
        if (list) list.push(pose); else tramGrid.set(k, [pose]);
      });
    }
  }

  for (const p of tramPoses) {
    let shift = p.term ? TRAM_MAX_SHIFT : 0;
    if (shift < TRAM_MAX_SHIFT) {
      const cx = cell(p.x), cz = cell(p.z);
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        for (const o of tramGrid.get(`${cx + dx},${cz + dz}`) ?? []) {
          if (p.c * o.c + p.s * o.s >= -.7) continue;
          const rx = o.x - p.x, rz = o.z - p.z;
          if (Math.abs(rx * p.c + rz * p.s) > tramLong * 2 + 2) continue;
          const sep = Math.abs(-rx * p.s + rz * p.c);
          if (sep < TRAM_PASS_NEED) shift = Math.max(shift, Math.min(TRAM_MAX_SHIFT, (TRAM_PASS_NEED - sep) * .65 + .1));
        }
      }
    }
    const extra = Math.max(shift, p.bends ? SWING : 0);
    push(p.x, p.z, p.h, tramLong, tramWide + extra);
    if (p.bends) pushTrailing(p.x, p.z, p.h, p.late, tramLong, tramWide);
    if (shift > .05) {
      const sw = tramWide + shift * .75;
      push(p.x, p.z, p.h + SWERVE_YAW, tramLong, sw);
      push(p.x, p.z, p.h - SWERVE_YAW, tramLong, sw);
    }
  }

  const busIds = Object.keys(buses);
  const driveSide = cityDriveSide(map.city);
  const bakedTraffic = cityMapFiles(map.city)?.traffic, profile = bakedTraffic ? resolveCityTrafficProfile(map.city) : undefined;
  const roadMeta: SessionTrafficRoadMeta = bakedTraffic && profile
    ? packSessionTrafficRoad({
        cityId: map.city, profile,
        nodes: bakedTraffic.nodes as never, links: bakedTraffic.links as never,
        parking: [], depots: [], taxiRanks: [], signals: [], crossings: [],
        bikeLinks: [], tramOnlyLinks: [],
      }, scale, 0.75, 0.16)
    : { nodes: "0", links: "0", halves: "0" };
  const driven = noteBusLines(map, buses, roadMeta, driveSide);
  for (let i = 0; i < driven.length; i++) {
    const model = busModels.get(busIds[i] ?? "");
    const { length, width } = VEHICLE_SIZES[model === "double-decker-bus" ? "double-decker-bus" : "bus"];
    const long = length / 2 / CITY_UNIT, wide = width / 2 / CITY_UNIT;
    samplePath(driven[i]!, (x, z, h, bends, late) => {
      if (!near.has(`${cell(x)},${cell(z)}`)) return;
      push(x, z, h, long, wide + (bends ? SWING : 0));
      if (bends) pushTrailing(x, z, h, late, long, wide);
    });
  }
  return out;
}

/** The lanes the cars drive in, which also run beside the streets the road clearance knows: five numbers for each piece. */
export function carLanes(map: CityMap, scale: number): number[] {
  const baked = cityMapFiles(map.city)?.traffic, side = cityDriveSide(map.city) === "left" ? -1 : 1, out: number[] = [];
  const spots = new Map((baked?.nodes ?? []).map(({ index, at }) => [index, at]));
  for (const { from, to, classes, oneway } of baked?.links ?? []) {
    const a = spots.get(from), b = spots.get(to);
    if (!a || !b || !classes.includes("r")) continue;
    for (const [[ax = 0, , az = 0], [bx = 0, , bz = 0]] of oneway ? [[a, b]] as const : [[a, b], [b, a]] as const) {
      const far = Math.hypot(bx - ax, bz - az), h = Math.atan2(bz - az, bx - ax), pieces = Math.max(1, Math.ceil(far / CAR_PIECE));
      for (let n = 0; n < pieces; n++) {
        const f = (n + .5) / pieces;
        out.push(ax + (bx - ax) * f - Math.sin(h) * side * CAR_ASIDE * scale, az + (bz - az) * f + Math.cos(h) * side * CAR_ASIDE * scale, h, far / pieces / 2, CAR_WIDE * scale);
      }
    }
  }
  return out;
}
