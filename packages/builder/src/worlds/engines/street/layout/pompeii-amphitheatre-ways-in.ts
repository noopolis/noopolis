// The ways from the street to every seat of the Amphitheatre, through openings that are drawn: the north and south
// entrances, a door into the vaulted corridor (crypta), a passage mouth, the walk and an aisle for the two lower ranges;
// an outside stair, its landing, the terrace, a door under the boxes and an aisle for the highest (Mau 1899 pp. 216 to
// 218). Nobody is drawn inside the closed corridor. Metres in the building's own frame, points in the world.
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import {
  AMPHITHEATRE_LANDINGS, AMPHITHEATRE_PLAN as P, AMPHITHEATRE_STAIRS, VOMITORIUM_BAYS, amphitheatreFrame, bayAngles, mToU, stairAxes,
  type AmphitheatreFrame, type CaveaTierSpec,
} from "./pompeii-amphitheatre-plan.ts";
import { MOUTH_ROWS, wrapAngle, type AmphitheatreSeat } from "./pompeii-amphitheatre-seats.ts";
import { HOME_LANES, homePath, type UV } from "./pompeii-amphitheatre-homes.ts";
import { hash01, leg, wayOf, type Leg, type Way } from "./pompeii-venue-crowd.ts";
import { streetLevel } from "./pompeii-street-level.ts";
import type { Point3 } from "./street-path-types.ts";

/** Where along the straight entrances the crypta doors stand (metres from the centre), and how wide and high they are. */
export const CRYPTA_DOOR = { north: -45.2, south: 45.2, halfW: 0.7, crownM: 2.1, wallV: 2.15 } as const;
/** The steps from the walk up the dividing wall at each aisle of the middle range: outer radius and height, metres. */
export const WALL_STEPS: readonly (readonly [rIn: number, rOut: number, topM: number])[] = [[5.9, 6.15, 4.135], [6.15, 6.4, 4.39], [6.4, 6.65, 4.645]];
/** The steps in a door under the boxes, from the terrace up to the box floor: radii, and height over the terrace as a share. */
export const DOOR_STEPS: readonly (readonly [rIn: number, rOut: number, share: number])[] = [[32.35, 32.65, 1 / 3], [32.03, 32.35, 2 / 3]];
export const BOX_FLOOR_M = 14.38;
/** The middle of the walk between the first range and the passage mouths, clear of the steps. */
const WALK_R = 5.66, TERRACE_R = 33.15;
/** Beside a landing its parapets reach over the terrace, so people keep to the wall for this far to either side (radians). */
const BRIDGE_R = 32.74, BRIDGE_HALF = 0.1;

const tierOf = (id: CaveaTierSpec["id"]): CaveaTierSpec => P.tiers.find((t) => t.id === id)!;
const midOf = (bay: number): number => bayAngles(bay)[1];

/** The points of a row of the bowl's own kind: a ring arc at a height. */
function arc(f: AmphitheatreFrame, r: number, a0: number, a1: number, y: number): Point3[] {
  const turn = wrapAngle(a1 - a0), n = Math.max(1, Math.ceil(Math.abs(turn) / 0.03));
  return Array.from({ length: n + 1 }, (_, i) => { const [x, z] = f.ringAt(r, a0 + (turn * i) / n); return [x, y, z]; });
}
const at = (f: AmphitheatreFrame, r: number, theta: number, hM: number): Point3 => { const [x, z] = f.ringAt(r, theta); return [x, f.arenaY + mToU(hM), z]; };

/** Up (or down) an aisle between two rows, foot by foot on its half steps. `from` -1 starts below the first row. */
function aisle(f: AmphitheatreFrame, tier: CaveaTierSpec, theta: number, from: number, to: number): Point3[] {
  const up = to >= from, out: Point3[] = [];
  const rows = up ? Array.from({ length: to - from }, (_, i) => from + 1 + i) : Array.from({ length: from - to + 1 }, (_, i) => from - i);
  for (const k of rows) {
    const r0 = tier.rStartM + k * tier.rowDepthM, mid = r0 + tier.rowDepthM / 2, r1 = r0 + tier.rowDepthM, y = tier.yStartM + k * tier.rowRiseM;
    const half: Point3[] = [at(f, r0 + 0.04, theta, y + tier.rowRiseM / 2), at(f, mid - 0.04, theta, y + tier.rowRiseM / 2)];
    const whole: Point3[] = [at(f, mid + 0.04, theta, y + tier.rowRiseM), at(f, r1 - 0.04, theta, y + tier.rowRiseM)];
    if (up) out.push(...half, ...(k === to ? [whole[0]!] : whole));
    else out.push(...whole.reverse(), ...(k === to ? [] : half.reverse()));
  }
  return out;
}
/** Down a column of plain rows, each one full step high, from the row above the target to the target. */
function column(f: AmphitheatreFrame, tier: CaveaTierSpec, theta: number, from: number, to: number): Point3[] {
  const out: Point3[] = [];
  for (let k = from; k >= to; k--) {
    const r0 = tier.rStartM + k * tier.rowDepthM, y = tier.yStartM + (k + 1) * tier.rowRiseM;
    out.push(at(f, r0 + tier.rowDepthM - 0.06, theta, y), ...(k === to ? [] : [at(f, r0 + 0.06, theta, y)]));
  }
  return out;
}
/** Along the row from the aisle to the seat. */
function alongRow(f: AmphitheatreFrame, tier: CaveaTierSpec, row: number, a0: number, s: AmphitheatreSeat): Point3[] {
  const y = f.arenaY + mToU(tier.yStartM + (row + 1) * tier.rowRiseM), r0 = tier.rStartM + row * tier.rowDepthM, back = r0 + tier.rowDepthM / 2 + 0.06;
  const [a, , b] = bayAngles(0), clear = Math.sign(wrapAngle(s.theta - a0)) * Math.min(Math.abs(wrapAngle(s.theta - a0)), (b - a) * 0.24);
  return [...arc(f, back, a0, a0 + clear, y), ...arc(f, s.radialM, a0 + clear, s.theta, y)];
}

const streetOf = (map: CityMap) => (x: number, z: number): number => streetLevel(map, x, z);
/** The pavement of the two entrances and of the sand between them, which is drawn with the building. */
const paved = (u: number, v: number): boolean => (u > -73.2 && u < 56 && Math.abs(v) < 20) || (u > 44 && u < 56 && v >= 20 && v < 37.84);
/** Points along a street or tunnel line, on what is drawn there, `side` metres off its middle. `street` is the ground outside. */
export function onGround(f: Pick<AmphitheatreFrame, "at" | "tunnelFloorY">, line: readonly UV[], side: number, street?: (x: number, z: number) => number): Point3[] {
  const out: Point3[] = [], ways = line.slice(1).map(([u, v], i) => { const du = u - line[i]![0], dv = v - line[i]![1], len = Math.hypot(du, dv); return { du: du / len, dv: dv / len, len }; });
  const put = (u: number, v: number, du: number, dv: number): void => {
    const pu = u - dv * side, pv = v + du * side, [x, z] = f.at(pu, pv);
    out.push([x, (!street || paved(pu, pv) ? f.tunnelFloorY(pu, pv) : street(x, z)) + 0.004, z]);
  };
  ways.forEach(({ du, dv, len }, i) => {
    const [u0, v0] = line[i]!, before = ways[i - 1], n = Math.max(1, Math.ceil(len / 0.9)), clear = Math.abs(side);
    // A corner is one point between its two sides, with room around it, so the inner file does not fold over itself.
    const mu = before ? before.du + du : du, mv = before ? before.dv + dv : dv, m = Math.hypot(mu, mv);
    put(u0, v0, mu / m, mv / m);
    for (let k = 1; k <= n; k++) {
      const d = (len * k) / n;
      if (k === n ? i + 1 === ways.length : (i === 0 || d > clear) && (i + 1 === ways.length || len - d > clear)) put(u0 + du * d, v0 + dv * d, du, dv);
    }
  });
  return out;
}

const streets = new WeakMap<CityMap, Map<string, Leg>>();
/** The way from a house over the ground outside to an opening, laid once: everyone from that house to it walks it. */
function outside(map: CityMap, f: AmphitheatreFrame, s: AmphitheatreSeat, lane: string, line: readonly UV[], side: number): Leg {
  let kept = streets.get(map);
  if (!kept) streets.set(map, (kept = new Map()));
  const home = Math.floor(hash01(s.base + ".home") * HOME_LANES[lane]!.homes.length), key = `${lane}/${home}`;
  let hit = kept.get(key);
  if (!hit) {
    const near = onGround(f, line, side, streetOf(map)), [x, , z] = near[0]!, dx = (x - f.cx) * M, dz = (z - f.cz) * M;
    kept.set(key, (hit = leg([...onGround(f, [...homePath(lane, home), [dx * f.ux + dz * f.uz, dx * f.vx + dz * f.vz]], 0, streetOf(map)).slice(0, -1), ...near])));
  }
  return hit;
}

export const NORTH_LINE: readonly UV[] = [[-150, 44.2], [-97, 42.6], [-92.6, 38], [-90.6, 29], [-90.4, 14], [-89.41, 2.45], [-74, 0], [-67.5, 0], [CRYPTA_DOOR.north, 0]];
export const SOUTH_LINE: readonly UV[] = [[86, 118], [80.5, 90], [75.5, 72], [70, 62.6], [57, 57], [50.19, 49.08], [54.5, 39.5], [50.2, 34.6], [47.3, 31.4], [50.2, 18], [48.9, 1.2], [CRYPTA_DOOR.south, 0]];

/** The passage mouth nearest a bay, on the same stretch of the walk (the gates and the west passage cut it in three). */
function mouthFor(bay: number): number {
  const [lo, hi] = bay < 15 ? [1, 14] : bay < 30 ? [16, 29] : [31, 59];
  return [...VOMITORIUM_BAYS].filter((m) => m >= lo && m <= hi).reduce((best, m) => (Math.abs(m - bay) < Math.abs(best - bay) ? m : best));
}
/** The southern half of the corridor is cut off from the northern one, so it fills from the south entrance (Mau p.216). */
export const entranceOf = (mouth: number): "north" | "south" => (mouth > 15 && mouth < 45 ? "north" : "south");

/** Metres off the middle of an entrance: whoever uses the western door keeps to its side, so the two files never cross. */
const FILE_OFF = 1.05;

function lowerStreet(map: CityMap, f: AmphitheatreFrame, s: AmphitheatreSeat): Leg {
  const mouth = mouthFor(s.from), north = entranceOf(mouth) === "north";
  return outside(map, f, s, openingOf(s), north ? NORTH_LINE : SOUTH_LINE, (mouth < 30 ? 1 : -1) * (north ? 1 : -1) * FILE_OFF);
}

function lowerWay(map: CityMap, f: AmphitheatreFrame, s: AmphitheatreSeat): Way {
  const mouth = mouthFor(s.from), entrance = entranceOf(mouth), doorU = CRYPTA_DOOR[entrance];
  const west = mouth < 30 ? 1 : -1, street = lowerStreet(map, f, s), last = street.points.at(-1)!;
  const [dx, dz] = f.at(doorU, west * (CRYPTA_DOOR.wallV - 0.1));
  const legs: Leg[] = [street, leg([last, [dx, last[1], dz]])];
  const media = tierOf("media"), ima = tierOf("ima"), mouthA = midOf(mouth), walkY = f.arenaY + mToU(3.88);
  const inner = at(f, 10, mouthA, 3.88);
  legs.push(leg([[dx, last[1], dz], ...arc(f, 11.5, west > 0 ? (entrance === "north" ? Math.PI - 0.1 : 0.1) : (entrance === "north" ? Math.PI + 0.1 : -0.1), mouthA, walkY), inner], { hidden: true }));
  const target = s.aisle ?? s.from, pts: Point3[] = [inner, at(f, WALK_R + 0.6, mouthA, 3.88)];
  if (s.tier === "ima") {
    const theta = s.aisle === undefined ? s.theta : midOf(target);
    pts.push(...arc(f, WALK_R, mouthA, theta, walkY));
    if (s.aisle === undefined) pts.push(...column(f, ima, theta, ima.rows - 1, s.row), at(f, s.radialM, s.theta, ima.yStartM + (s.row + 1) * ima.rowRiseM));
    else pts.push(...aisle(f, ima, theta, ima.rows - 1, s.row), ...alongRow(f, ima, s.row, theta, s));
  } else {
    const theta = midOf(target), via = s.aisle === undefined ? MOUTH_ROWS : s.row;
    pts.push(...arc(f, WALK_R, mouthA, theta, walkY));
    pts.push(at(f, WALL_STEPS[0]![0] - 0.03, theta, 3.88));
    for (const [r0, r1, top] of WALL_STEPS) pts.push(at(f, r0 + 0.03, theta, top), at(f, r1 - 0.03, theta, top));
    pts.push(at(f, 6.7, theta, 4.9), at(f, 6.96, theta, 4.9), ...aisle(f, media, theta, -1, via));
    if (s.aisle !== undefined) pts.push(...alongRow(f, media, s.row, theta, s));
    else {
      const y = f.arenaY + mToU(media.yStartM + (via + 1) * media.rowRiseM);
      pts.push(...arc(f, media.rStartM + via * media.rowDepthM + 0.56, theta, s.theta, y), at(f, media.rStartM + via * media.rowDepthM + 0.05, s.theta, media.yStartM + (via + 1) * media.rowRiseM), ...column(f, media, s.theta, via - 1, s.row), at(f, s.radialM, s.theta, media.yStartM + (s.row + 1) * media.rowRiseM));
    }
  }
  legs.push(leg(pts, { walled: true }));
  return wayOf(legs, street.far.at(-1)!);
}

/** Street approaches to each outside stair from the end of its lane, ending a step before its foot. */
export const STAIR_STREETS: Readonly<Record<string, readonly UV[]>> = {
  "stair-sse-single": [[90, 118], [84.5, 90], [79.5, 71], [72, 58.8], [60, 54.4], [55.8, 50.6], [58.2, 42]],
  "stair-wnw-south": [[-82.8, 117], [-82.75, 85], [-81.75, 70], [-80.8, 60], [-74, 59.2], [-44, 58.9], [-36.5, 58.69], [-42.6, 50.4]],
  "stair-wnw-north": [[-84.45, 117], [-84.45, 85], [-84, 66], [-84, 50], [-83.3, 38], [-80.45, 20.08], [-71, 23.2]],
  "stair-nne-single": [[-92, -20], [-87.5, -25], [-75.5, -24], [-65.6, -31]],
  "stair-wsw-south": [[82, 118], [76.5, 90], [71.5, 73], [66, 66], [56, 62.6], [41, 60.6], [33.11, 56.13], [25, 53.2]],
  "stair-wsw-north": [[-81.1, 117], [-81.1, 85], [-80, 70], [-79.3, 62.5], [-72, 61.4], [-26, 61.2], [-20, 57.5], [-9.5, 53.4]],
};
/** Metres from a flight's inner edge that people climb at: the middle between the wall and the parapet. */
const STAIR_LINE = 0.82, STAIR_TREADS = 20, CORNER_M = 0.5;

const landingAngle = (l: (typeof AMPHITHEATRE_LANDINGS)[number]): number => {
  const u = (l.aUV[0] + l.bUV[0]) / 2, v = (l.aUV[1] + l.bUV[1]) / 2;
  return Math.atan2(v / (P.arenaMinorM / 2 + 34), u / (P.arenaMajorM / 2 + 34));
};

type Flight = (typeof AMPHITHEATRE_STAIRS)[number];
/** The landing nearest an outer door, and which of its flights a place climbs by. */
function climbTo(s: AmphitheatreSeat): { landing: (typeof AMPHITHEATRE_LANDINGS)[number]; flight: Flight } {
  const door = midOf(s.from), off = (l: (typeof AMPHITHEATRE_LANDINGS)[number]): number => Math.abs(wrapAngle(landingAngle(l) - door));
  const landing = AMPHITHEATRE_LANDINGS.reduce((best, l) => (off(l) < off(best) ? l : best));
  const joins = (t: UV): boolean => [landing.aUV, landing.bUV].some((e) => Math.hypot(e[0] - t[0], e[1] - t[1]) < 0.1);
  const flights = AMPHITHEATRE_STAIRS.filter((st) => joins(st.topUV));
  return { landing, flight: flights[Math.floor(hash01(s.base + ".stair") * flights.length)]! };
}
/** The opening a place is reached by: a door of an entrance, or a landing of the outside stairs. */
export function openingOf(s: AmphitheatreSeat): string {
  if (s.tier === "summa") return climbTo(s).landing.id;
  const mouth = mouthFor(s.from);
  return `${entranceOf(mouth)}.${mouth < 30 ? "west" : "east"}`;
}

const footOf = ({ footUV: [u, v], topUV }: Flight): UV => { const { tu, tv, nu, nv } = stairAxes([u, v], topUV); return [u - tu * 0.3 + nu * STAIR_LINE, v - tv * 0.3 + nv * STAIR_LINE]; };
const upperStreet = (map: CityMap, f: AmphitheatreFrame, s: AmphitheatreSeat, flight: Flight): Leg => outside(map, f, s, flight.id, [...STAIR_STREETS[flight.id]!, footOf(flight)], 0);

function upperWay(map: CityMap, f: AmphitheatreFrame, s: AmphitheatreSeat): Way {
  const door = midOf(s.from), terraceY = f.extY + mToU(P.lowerWallHeightM), { landing, flight } = climbTo(s);
  const { len, tu, tv, nu, nv } = stairAxes(flight.footUV, flight.topUV);
  const onStair = (d: number, off: number, y: number): Point3 => { const [x, z] = f.at(flight.footUV[0] + tu * d + nu * off, flight.footUV[1] + tv * d + nv * off); return [x, y, z]; };
  const way = upperStreet(map, f, s, flight), pts: Point3[] = [way.points.at(-1)!], y0 = f.groundY(flight.footUV[0], flight.footUV[1]) + mToU(0.06);
  for (let k = 0; k < STAIR_TREADS; k++) {
    const y = y0 + ((terraceY - y0) * (k + 1)) / STAIR_TREADS;
    pts.push(onStair((k / STAIR_TREADS) * len + 0.03, STAIR_LINE, y), onStair(((k + 1) / STAIR_TREADS) * len - 0.03, STAIR_LINE, y));
  }
  const ax = stairAxes(landing.aUV, landing.bUV), mid: UV = [(landing.aUV[0] + landing.bUV[0]) / 2, (landing.aUV[1] + landing.bUV[1]) / 2];
  const [lx, lz] = f.at(mid[0] + ax.nu * STAIR_LINE, mid[1] + ax.nv * STAIR_LINE);
  const a0 = landingAngle(landing), round = wrapAngle(door - a0), along = Math.abs(round) > BRIDGE_HALF + 0.06, a1 = along ? a0 + Math.sign(round) * BRIDGE_HALF : door;
  // Round the corner on the landing, so two people who follow each other do not meet in it.
  const bridge = arc(f, BRIDGE_R, a0, a1, terraceY), short = ([x, , z]: Point3): Point3 => { const t = Math.min(0.5, mToU(CORNER_M) / Math.hypot(x - lx, z - lz)); return [lx + (x - lx) * t, terraceY, lz + (z - lz) * t]; };
  pts.push(short(pts.at(-1)!), short(bridge[0]!));
  const joins = way.far.at(-1)! + leg(pts).far.at(-1)!;
  pts.push(...bridge);
  if (along) pts.push(...arc(f, TERRACE_R, a1 + Math.sign(round) * 0.01, door, terraceY));
  const floorM = BOX_FLOOR_M, terraceM = floorM - ((f.arenaY + mToU(floorM) - terraceY) / mToU(1));
  for (const [r0, r1, share] of DOOR_STEPS) { const h = terraceM + (floorM - terraceM) * share; pts.push(at(f, r1 - 0.04, door, h), at(f, r0 + 0.04, door, h)); }
  const summa = tierOf("summa"), inside: Point3[] = [at(f, 31.98, door, floorM), at(f, 29.9, door, floorM)];
  inside.push(...aisle(f, summa, door, summa.rows - 1, s.row), ...alongRow(f, summa, s.row, door, s));
  return wayOf([way, leg([...pts, inside[0]!]), leg(inside, { walled: true })], joins);
}

/** The whole way from a house to a seat. Its first leg, up to the building, is shared by all who come from there. */
export function wayToSeat(map: CityMap, b: MapBuilding, s: AmphitheatreSeat): Way {
  const f = amphitheatreFrame(map, b);
  return s.tier === "summa" ? upperWay(map, f, s) : lowerWay(map, f, s);
}
/** The street part of that way: the same leg for everyone who comes from one house by one opening. */
export function streetOfSeat(map: CityMap, b: MapBuilding, s: AmphitheatreSeat): Leg {
  const f = amphitheatreFrame(map, b);
  return s.tier === "summa" ? upperStreet(map, f, s, climbTo(s).flight) : lowerStreet(map, f, s);
}
