// Who sits where in the Colosseum on a day of the games and how each gets there: from the square to the arch whose number
// is on the token, through the passages out of sight, out of a door between the rows, down the stairs and along the row.
// Attested: senators at the arena, citizens in togas above them, the poor higher up, women under the colonnade
// (Suetonius, Augustus 44; Calpurnius, Eclogue 7). Inferred: which arch leads to which door. Half of the fifty thousand
// places are taken: a place is a little wider than the forty centimetres the Romans gave it.
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { groundSurfaceY } from "./city-ground-level.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import {
  AISLES, axes, BAYS, BOX, boxSeats, colosseumSite, CUT_ROWS, cuttingAt, cuttingBay, cuttingEnd, depthOf, ENTRY_BAYS, GATE, ovalDepth, PODIUM, RANKS, rowAt, SEAT_DOORS, TOP,
  type ColosseumSite, type Rank, type SeatDoor,
} from "./colosseum-plan.ts";
import { PASSAGE, PAVING } from "./colosseum-outside.ts";
import type { Spectator, StandsPart } from "./pompeii-amphitheatre-stands.ts";
import { dressOf, type Dress } from "./colosseum-dress.ts";
import { alongWay, dressedId, hash01, leg, WALK_PACE_M, wayOf, type Body, type VenueShellOf, type Way } from "./pompeii-venue-crowd.ts";
import { ROME_SHOW } from "./rome-show-hours.ts";
import type { Point3 } from "./street-path-types.ts";

type RankId = Rank["id"] | "box";
type Outfits = Parameters<typeof dressedId>[1];
export interface ColosseumSeat {
  readonly id: string;
  readonly rank: RankId;
  readonly row: number;
  /** Where along the ring, in bays, and the whole bay that is in. */
  readonly along: number;
  readonly bay: number;
  readonly at: Point3;
  readonly heading: number;
  readonly step: number;
  /** The arch of the outside wall this place is reached by, and the door to the seats. */
  readonly arch: number;
  readonly door: SeatDoor | undefined;
  readonly dress: Dress;
  /** Drawn too while everybody still wears the old figure: one in three. */
  readonly few: boolean;
}
interface House {
  readonly map: CityMap; readonly site: ColosseumSite; readonly seats: readonly ColosseumSeat[]; readonly shell: VenueShellOf;
  /** The minute each sets out for the arch, and the minute each is back in the square. */
  readonly come: Float64Array; readonly go: Float64Array;
  readonly blocks: readonly Block[]; readonly square: StandsPart;
}
interface Block extends StandsPart { readonly places: readonly number[]; readonly corners: readonly Point3[]; readonly offset: number }

/** Beside a cutting stand its balustrade and a beast at the foot of it, out to 1.16 m from the middle (colosseum-stones.ts); a shoulder more is free. */
const BESIDE_CUT = 1.46;
/** Metres of bench for one place, the share of places taken by rank, and how far out in the square a way begins. */
const PLACE = .62, SQUARE = 24;
const TAKEN: Readonly<Record<Rank["id"], number>> = { podium: .86, first: .9, second: .88, third: .86, wood: .8 }, FEW: typeof TAKEN = { podium: .68, first: .42, second: .36, third: .33, wood: .32 };
/** What the people of a rank wear, each dress with its share, and whether they are men or women. */
const WEARS: Readonly<Record<RankId, readonly [readonly (readonly [Outfits[number], number])[], Body]>> = {
  box: [[["toga", 1]], "man"], podium: [[["toga", 1]], "man"], first: [[["toga", .65], ["tunica-citizen", .35]], "man"],
  second: [[["toga", .35], ["tunica-citizen", .25], ["tunica-opifex", .25], ["worker-cloak", .15]], "man"],
  third: [[["tunica-poor", .35], ["tunica-opifex", .3], ["tunica-servus", .2], ["worker-cloak", .15]], "man"], wood: [[["tunica-femina", .6], ["stola-palla", .4]], "woman"],
};
/** No way is longer than this, metres: who set out that long ago has arrived. */
export const LONGEST = 115;
/** How many files pass one arch, coming and going. */
const FILES = 14, LONGEST_MIN = LONGEST / WALK_PACE_M, FILE_MIN = 1.05 / WALK_PACE_M;

const apart = (a: number, b: number): number => { const d = Math.abs(a - b) % BAYS; return Math.min(d, BAYS - d); };
const nearest = <T>(list: readonly T[], bay: number, of: (item: T) => number): T => list.reduce((best, item) => (apart(of(item), bay) < apart(of(best), bay) ? item : best));

/** The door that serves a place, and the stairs taken from there. Rows below a cutting fill from it, those beside it and
 * above from the walkway behind them, and nobody walks along a row across a cutting. */
export function wayIn(rank: Rank, row: number, bay: number): { readonly door: SeatDoor; readonly aisle: number } {
  const own = SEAT_DOORS.filter((d) => d.serves === rank.id), cuts = own.filter((d) => d.kind === "slope");
  if (rank.id === "podium" || rank.id === "third" || rank.id === "wood") { const door = nearest(own, bay, (d) => d.bay); return { door, aisle: door.bay }; }
  const first = cuttingAt(rank, cuts[0]!.bay)!.row;
  if (row < first) { const door = nearest(cuts, bay, (d) => d.bay); return { door, aisle: door.bay }; }
  const beside = row < first + CUT_ROWS, blocked = (aisle: number): boolean => beside && cuts.some((d) => apart(d.bay, aisle) + apart(d.bay, bay) <= apart(aisle, bay) + .01);
  const aisle = nearest(AISLES[rank.id].filter((a) => !blocked(a)), bay, (a) => a);
  return { door: nearest(own.filter((d) => d.kind === "wall"), aisle, (d) => d.bay), aisle };
}

/** Where the feet of someone on a row are, metres. */
const footAt = (rank: Rank, row: number): number => (row ? rowAt(rank, row - 1).height : rank.height[0]);
const seatRadius = (rank: Rank, row: number): number => rowAt(rank, row).radius + .24;

function seatsOf(site: ColosseumSite): ColosseumSeat[] {
  const seats: ColosseumSeat[] = [];
  const look = (bay: number): number => { const [nx, nz] = site.outward(bay, depthOf(40)); return Math.atan2(-nz, -nx); };
  // Bay after bay of a rank, so a block of seats is one run of the list.
  for (const rank of RANKS) for (let bay = 0; bay < BAYS; bay++) {
    for (let row = 0; row < rank.rows; row++) {
      const { height } = rowAt(rank, row), radius = seatRadius(rank, row), depth = depthOf(radius);
      const a = site.at(bay - .5, depth, 0), b = site.at(bay + .5, depth, 0), wide = Math.hypot(b[0] - a[0], b[2] - a[2]) * M, count = Math.floor(wide / PLACE);
      // Cuttings run straight, so one may leave the bay of its door on its way back.
      const cuts = [-1, 0, 1].flatMap((d) => { const cut = cuttingAt(rank, (bay + d + BAYS) % BAYS); return cut && row >= cut.row && row <= cut.row + CUT_ROWS ? [cuttingBay(cut.door, radius) - cut.door.bay + d] : []; });
      for (let k = 0; k < count; k++) {
        const s = (k + .5) / count - .5, along = bay + s, id = `colosseum.${rank.id}.${row}.${bay}.${k}`;
        // Friends and households sit together, so the gaps lie between them.
        const chance = hash01(`${rank.id}.${row}.${bay}.${k >> 2}`, 5) * .35 + hash01(id) * .65;
        if (chance > takenBelow(TAKEN[rank.id])) continue;
        if (cuts.some((middle) => Math.abs(s - middle) * wide < BESIDE_CUT) || AISLES[rank.id].some((aisle) => apart(aisle, along) * wide < .85) || inBox(rank, row, along, wide)) continue;
        const { door } = wayIn(rank, row, along);
        seats.push({ id, rank: rank.id, row, along, bay, at: site.at(along, depth, height), heading: look(along), step: (height - footAt(rank, row)) / M, door, arch: nearest(ENTRY_BAYS[rank.id], door.bay, (e) => e),
          dress: dressOf(rank.id, row, hash01(id, 17)), few: hash01(id, 23) < FEW[rank.id] });
      }
    }
  }
  for (const gate of [GATE.emperor, GATE.giver]) boxSeats(gate === GATE.emperor).forEach((s, k) => {
    const [x, y, z] = site.at(gate, depthOf(PODIUM.front + BOX.seat), BOX.floor + .5 + (k ? 0 : .3)), [nx, nz] = site.outward(gate);
    seats.push({ id: `colosseum.box.${gate}.${k}`, rank: "box", row: 0, along: gate, bay: gate, at: [x - nz * s / M, y, z + nx * s / M], heading: look(gate), step: .45 / M, door: undefined, arch: gate, dress: "senator", few: true });
  });
  return seats;
}
/** Below which sum of a company's roll (35 parts) and one's own (65) that share of the places is taken. */
const takenBelow = (share: number): number => 1 - Math.sqrt(2 * .35 * .65 * (1 - share));
/** The two boxes stand on the lowest rows. */
const inBox = (rank: Rank, row: number, along: number, wide: number): boolean =>
  rowAt(rank, row).radius < 31.6 && [GATE.emperor, GATE.giver].some((gate) => apart(gate, along) * wide < BOX.half + .9);

const outsideRings = new WeakMap<CityMap, readonly (readonly [x: number, z: number, r: number])[]>();
function colosseumOutsideObstacles(map: CityMap, site: ColosseumSite): readonly (readonly [x: number, z: number, r: number])[] {
  let list = outsideRings.get(map);
  if (!list) {
    const found: [number, number, number][] = [];
    for (const b of map.buildings) {
      if (b.hidden || b.outline || b.name === "Amphitheatrum Flavium" || !b.rings[0]?.length) continue;
      if (Math.hypot(b.centre[0] - site.frame.cx, b.centre[1] - site.frame.cz) > 75) continue;
      let maxR = 0;
      for (const p of b.rings[0]) {
        const d = Math.hypot(p[0] - b.centre[0], p[1] - b.centre[1]);
        if (d > maxR) maxR = d;
      }
      if (b.name === "Meta Sudans") maxR = Math.max(maxR, 8 / M);
      found.push([b.centre[0], b.centre[1], maxR + 0.7]);
    }
    outsideRings.set(map, (list = found));
  }
  return list;
}

/** Routes a Colosseum square approach smoothly around any nearby fountain ring or monument (e.g. Meta Sudans). */
function detourOutside(raw: Point3[], site: ColosseumSite, map: CityMap): Point3[] {
  const obstacles = colosseumOutsideObstacles(map, site);
  if (!obstacles.length || raw.length < 2) return raw;
  const cx = site.frame.cx, cz = site.frame.cz;
  const deflect = (p: Point3, ox: number, oz: number, r: number, side: number): Point3 => {
    const dx = p[0] - ox, dz = p[2] - oz, d = Math.hypot(dx, dz);
    if (d >= r) return p;
    // Push smoothly along the chosen side of the fountain ring so nobody crosses through the basin or outer kerb.
    const rx = ox - cx, rz = oz - cz, rLen = Math.hypot(rx, rz) || 1;
    const tx = (-rz / rLen) * side, tz = (rx / rLen) * side;
    const ux = d > 1e-4 ? dx / d : tx, uz = d > 1e-4 ? dz / d : tz;
    const bx = ux + tx * 0.45, bz = uz + tz * 0.45, bLen = Math.hypot(bx, bz) || 1;
    const nx = ox + (bx / bLen) * (r + 0.08), nz = oz + (bz / bLen) * (r + 0.08);
    return [nx, map.hasTerrain ? groundSurfaceY(map, nx, nz) : p[1], nz];
  };
  let pts = raw;
  for (const [ox, oz, r] of obstacles) {
    const touches = pts.some((p) => (p[0] - ox) ** 2 + (p[2] - oz) ** 2 < r * r);
    if (!touches) continue;
    const start = pts[0]!;
    const cross = (ox - cx) * (start[2] - cz) - (oz - cz) * (start[0] - cx);
    const side = cross >= 0 ? 1 : -1;
    const curved: Point3[] = [];
    for (let i = 0; i < pts.length; i++) {
      const cur = deflect(pts[i]!, ox, oz, r, side);
      if (curved.length) {
        const prev = curved[curved.length - 1]!;
        const mx = (prev[0] + cur[0]) * 0.5, mz = (prev[2] + cur[2]) * 0.5;
        if ((mx - ox) ** 2 + (mz - oz) ** 2 < r * r) curved.push(deflect([mx, (prev[1] + cur[1]) * 0.5, mz], ox, oz, r, side));
      }
      curved.push(cur);
    }
    pts = curved;
  }
  return pts;
}

/** The whole way of one place, from the square to the row. */
export function wayOfSeat(site: ColosseumSite, seat: ColosseumSeat, map?: CityMap): Way {
  const { arch } = seat, rawOutside: Point3[] = [], lane = (hash01(seat.id, 9) - .5) * .22;
  const seatGround = (bay: number, out: number, h: number): Point3 => {
    const p = site.at(bay, -out, h);
    if (!map?.hasTerrain) return p;
    const surface = groundSurfaceY(map, p[0], p[2]);
    // Inside the Colosseum's own 10 cm apron (out <= PAVING) step on the higher of apron and paving; outside stand on groundSurfaceY.
    return [p[0], out <= PAVING && site.free(bay, -out) ? Math.max(surface, p[1] + 0.1 / M) : surface, p[2]];
  };
  for (let out = SQUARE; out > 6; out -= 1) rawOutside.push(seatGround(arch + lane, out, site.ground(arch, -out)));
  const outside = map ? detourOutside(rawOutside, site, map) : rawOutside;
  // Up the steps at the foot of the wall, as many as there are.
  const low = Math.min(0, site.ground(arch, -5)), run = Math.max(.1, -low / .3 * .42);
  outside.push(seatGround(arch + lane, 1.5 + run, low), site.at(arch + lane, -1.5, 0), site.at(arch + lane, PASSAGE, 0));
  const inside: Point3[] = [], { door } = seat, rank = RANKS.find((r) => r.id === seat.rank);
  if (door && rank) {
    const { aisle } = wayIn(rank, seat.row, seat.along), wall = door.kind === "wall", p = (bay: number, radius: number, h: number): void => { inside.push(site.at(bay, depthOf(radius), h)); };
    p(wall ? door.bay : cuttingBay(door, cuttingEnd(door)), wall ? door.radius : cuttingEnd(door), door.floor);
    if (wall) {
      const walk = door.radius - (rank.id === "third" ? .3 : .8), turn = aisle - door.bay, way = turn > BAYS / 2 ? turn - BAYS : turn < -BAYS / 2 ? turn + BAYS : turn;
      for (let i = 0, n = Math.max(1, Math.ceil(Math.abs(way) * 2)); i <= n; i++) p(door.bay + way * i / n, walk, door.floor);
    } else p(aisle, door.radius, door.floor);
    const last = wall ? rank.rows - 1 : Math.max(seat.row, (cuttingAt(rank, door.bay)?.row ?? rank.rows) - 1);
    for (let row = last; row >= seat.row; row--) p(aisle, rowAt(rank, row).radius - .15, footAt(rank, row));
    const turn = seat.along - aisle, way = turn > BAYS / 2 ? turn - BAYS : turn < -BAYS / 2 ? turn + BAYS : turn;
    for (let i = 1, n = Math.max(1, Math.ceil(Math.abs(way) * 2)); i <= n; i++) p(aisle + way * i / n, rowAt(rank, seat.row).radius - .15, footAt(rank, seat.row));
  } else inside.push(site.at(arch, depthOf(PODIUM.front + BOX.deep - .5), BOX.floor), [seat.at[0], seat.at[1] - seat.step, seat.at[2]]);
  return wayOf([leg(outside), leg([outside.at(-1)!, inside[0]!], { hidden: true }), leg(inside, { walled: true })]);
}

const houses = new WeakMap<MapBuilding, House>();
function houseOf(map: CityMap, b: MapBuilding): House {
  const hit = houses.get(b);
  if (hit) return hit;
  const site = colosseumSite(map, b), seats = seatsOf(site), n = seats.length, come = new Float64Array(n), go = new Float64Array(n);
  const lines = new Map<number, number[]>(), groups = new Map<string, number[]>(), 
    // People come in company: at each arch a file of them, one file after another through the morning.
    turn = (i: number): number => (Math.floor((i * .618034) % 1 * FILES) + (seats[i]!.arch * .618034) % 1) / FILES;
  seats.forEach((s, i) => {
    for (const [group, key] of [[lines, s.arch], [groups, `${s.rank}.${Math.floor(s.bay / 4)}`]] as [Map<unknown, number[]>, unknown][]) { const list = group.get(key); if (list) list.push(i); else group.set(key, [i]); }
  });
  // At one arch each has a turn, a step behind the one before.
  const queue = (line: readonly number[], from: number, to: number, minutes: Float64Array): void => {
    let last = -Infinity;
    for (const i of [...line].sort((p, q) => turn(p) - turn(q))) minutes[i] = last = Math.max(from + turn(i) * (to - from), last + FILE_MIN);
  };
  for (const line of lines.values()) { queue(line, ROME_SHOW.open, ROME_SHOW.full - LONGEST_MIN, come); queue(line, ROME_SHOW.leave + LONGEST_MIN, ROME_SHOW.end, go); }
  const old = [...groups.values()].map((places) => places.filter((i) => seats[i]!.few)).filter((places) => places.length);
  const blocks = old.map((places, k): Block => ({ ...around(places.map((i) => seats[i]!.at)), places, corners: cornersOf(places.map((i) => seats[i]!)), offset: (k * .618) % 1 }));
  const { frame, y0 } = site, { a, b: short } = axes(0);
  const house: House = { map, site, seats, come, go, blocks, square: { at: site.put(0, 0, 10), radius: (a + SQUARE) / M },
    shell: [frame.cx, frame.cz, a / M, y0 + TOP / M, frame.u[0]!, frame.u[1]!, a / short] };
  houses.set(b, house);
  return house;
}
/** The first and last places of the lowest and of the highest row. */
function cornersOf(places: readonly ColosseumSeat[]): readonly Point3[] {
  return [places[0]!.row, places.at(-1)!.row].flatMap((row) => { const own = places.filter((s) => s.row === row); return [own[0]!.at, own.at(-1)!.at]; });
}
function around(points: readonly Point3[]): StandsPart {
  const low = [0, 1, 2].map((k) => points.reduce((v, p) => Math.min(v, p[k]!), Infinity)), high = [0, 1, 2].map((k) => points.reduce((v, p) => Math.max(v, p[k]!), -Infinity));
  return { at: [(low[0]! + high[0]!) / 2, (low[1]! + high[1]!) / 2, (low[2]! + high[2]!) / 2], radius: Math.hypot(high[0]! - low[0]!, high[1]! - low[1]!, high[2]! - low[2]!) / 2 + 1 };
}

export const colosseumSeating = (map: CityMap, b: MapBuilding): readonly ColosseumSeat[] => houseOf(map, b).seats;
export const colosseumShell = (map: CityMap, b: MapBuilding): VenueShellOf => houseOf(map, b).shell;

const names = new WeakMap<ColosseumSeat, string>();
/** Who sits there: an id that wears the dress of the rank. */
export function sitterOf(seat: ColosseumSeat): string {
  let id = names.get(seat);
  if (!id) {
    const [wears, body] = WEARS[seat.rank];
    let share = hash01(seat.id, 3);
    const [dress] = wears.find(([, part]) => (share -= part) < 0) ?? wears[0]!;
    names.set(seat, id = dressedId(seat.id, [dress], body));
  }
  return id;
}

/** What happens in the arena stirs the house: how much, from 0 to 1, and a count that goes on every few seconds. */
export interface Stir { readonly level: number; readonly beat: number }
const CALM: Stir = { level: 0, beat: 0 };
const STAND_AHEAD = .3 / M;
/** Between bouts many stand up for a moment, and a few do at any time. */
const BOUT_MIN = 15;
export const boutEnds = (minute: number): boolean => { const into = minute % BOUT_MIN; return into > 12.6 && into < 14; };
function standsUp(seat: ColosseumSeat, i: number, minute: number, { level, beat }: Stir): "cheer" | "applaud" | undefined {
  if (minute < ROME_SHOW.full || minute >= ROME_SHOW.leave || seat.rank === "box") return undefined;
  if (level > 0) return hash01(`${i >> 2}.${beat}.up`) * .5 + hash01(`${i}.${beat}.up`) * .5 < .12 + level * .5 ? (i % 3 ? "cheer" : "applaud") : undefined;
  const end = boutEnds(minute), spell = end ? 0 : Math.floor(minute / 1.9 + (i % 7) / 7);
  return hash01(`${i >> 2}.${spell}.up`) * .6 + hash01(`${i}.${spell}.up`) * .4 < (end ? .4 : .13) ? (i % 3 ? "cheer" : "applaud") : undefined;
}

/** On the seat for longer than any way takes, just there, under way, or neither here nor in sight. */
function whereIs({ map, site, seats, come, go }: House, i: number, minute: number, sees: HouseView["seesPoint"]): "seated" | "arrived" | Spectator | undefined {
  const since = minute - come[i]!, left = go[i]! - minute;
  if (since < 0 || left < 0) return undefined;
  const going = left < since, d = Math.min(since, left) * WALK_PACE_M / M;
  if (d >= LONGEST / M) return "seated";
  const seat = seats[i]!;
  let way = ways.get(seat);
  if (!way) ways.set(seat, way = wayOfSeat(site, seat, map));
  if (d >= way.length) return "arrived";
  const spot = alongWay(way, going ? way.length - d : d, going, sees);
  if (!spot) return undefined;
  let at = spot.at;
  if (!spot.walled && map.hasTerrain) {
    const [u, , v] = site.along(at[0] - site.frame.cx, 0, at[2] - site.frame.cz);
    const depth = ovalDepth(u * M, v * M);
    if (depth < -6) {
      const surface = groundSurfaceY(map, at[0], at[2]);
      const y = depth >= -PAVING ? Math.max(surface, GROUND_Y + map.groundOffset(at[0], at[2]) + 0.1 / M) : surface;
      at = [at[0], y, at[2]];
    }
  }
  return { index: i, ...spot, at, ...(going && { stride: -d }) };
}
/** Marks in `there` who of the whole house sits at this minute (1) and hands over who walks in sight. */
export function colosseumArrivals(map: CityMap, b: MapBuilding, minute: number, there: Uint8Array, walks: (person: Spectator, i: number) => void, sees?: HouseView["seesPoint"]): void {
  const house = houseOf(map, b);
  for (let i = 0; i < there.length; i++) {
    const now = whereIs(house, i, minute, sees), sits = now === "seated" || now === "arrived";
    there[i] = sits ? 1 : 0;
    if (now && !sits) walks(now as Spectator, i);
  }
}

const seated = new WeakMap<ColosseumSeat, Spectator>(), ways = new WeakMap<ColosseumSeat, Way>();
type Emit = (person: Spectator, seat: ColosseumSeat) => void;
export interface HouseView { sees(part: StandsPart): boolean; seesPoint?(x: number, y: number, z: number): boolean; whole?(block: Block, moment: number, people: (emit: Emit) => void): boolean }

/** Hands everybody at this minute to `emit`: on the way in, on their seat, on the way out. */
export function colosseumPeople(map: CityMap, b: MapBuilding, minute: number, emit: Emit, view: HouseView = { sees: () => true }, stir: Stir = CALM): void {
  if (minute < ROME_SHOW.open || minute > ROME_SHOW.end + 1) return;
  const house = houseOf(map, b), { seats, blocks, square } = house;
  if (!view.sees(square)) return;
  const place = (i: number, to: Emit): void => {
    const seat = seats[i]!, act = standsUp(seat, i, minute, stir);
    if (act) { const [x, y, z] = seat.at; to({ index: i, at: [x + Math.cos(seat.heading) * STAND_AHEAD, y - seat.step, z + Math.sin(seat.heading) * STAND_AHEAD], heading: seat.heading, activity: act, walled: true }, seat); return; }
    let person = seated.get(seat);
    if (!person) seated.set(seat, person = { index: i, at: seat.at, heading: seat.heading, posture: "seated", activity: "listening", step: seat.step, walled: true });
    to(person, seat);
  };
  for (const block of blocks) {
    const moment = stir.level ? -1 - stir.beat : Math.floor(minute * 8 + block.offset), steady: number[] = [], inView = view.sees(block);
    for (const i of block.places) {
      const now = whereIs(house, i, minute, view.seesPoint);
      if (now === "seated") steady.push(i); else if (now === "arrived") { if (inView) place(i, emit); } else if (now) emit(now, seats[i]!);
    }
    if (inView && steady.length && !(steady.length === block.places.length && view.whole?.(block, moment, (to) => { for (const i of steady) place(i, to); }))) for (const i of steady) place(i, emit);
  }
}
