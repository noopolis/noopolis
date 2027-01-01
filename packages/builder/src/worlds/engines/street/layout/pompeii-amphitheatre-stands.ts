// When every spectator of the Amphitheatre comes, sits and goes. Each has a turn at the opening they use, an entrance
// or a flight of the outside stairs, and all walk at one pace. Two people with different turns therefore stay a step
// apart wherever their ways run together, from the street to the row, and nobody has to be moved out of another's way.
// Inferred: the turns, and how many stand up at once. A full day of about eight places in ten follows the programmes
// painted on the walls of the town, which name twenty or thirty pairs and people from the towns around.
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { bayAngles } from "./pompeii-amphitheatre-plan.ts";
import { amphitheatreSeats, wrapAngle, type AmphitheatreSeat } from "./pompeii-amphitheatre-seats.ts";
import { sellerAt, sellersOf, type Seller } from "./pompeii-amphitheatre-vendors.ts";
import { openingOf, streetOfSeat, wayToSeat } from "./pompeii-amphitheatre-ways-in.ts";
import { alongWay, hash01, WALK_PACE_M, wayMinutes, wayOf, type Leg, type MovingPerson, type Way } from "./pompeii-venue-crowd.ts";
import { AMPHITHEATRE, POMPEII_VENUE_DATA, type VenueData } from "./pompeii-venue-schedule.ts";

/** Longest walk from a house to a seat, minutes. */
export const LONGEST_WALK_MIN = 11;
/** Longest part of it before the turn at the opening is counted, minutes. */
export const LONGEST_LEAD_MIN = 6;
/** Metres between two people who follow each other through an opening. */
export const FILE_GAP_M = 1.05;
const GAP_MIN = FILE_GAP_M / WALK_PACE_M;
/** The length of a way is known before it is laid, to within this many minutes. */
const SLACK_MIN = 0.6;

interface Turns {
  readonly seats: readonly AmphitheatreSeat[];
  /** The minute each passes the mark before the opening where turns are counted, coming and going. */
  readonly come: Float64Array;
  readonly go: Float64Array;
  /** About how long each walks from there, minutes. */
  readonly about: Float32Array;
  /** The street part of each way, as an index in `streets`. */
  readonly street: Uint16Array;
  readonly streets: readonly Street[];
  readonly sellers: readonly Seller[];
  readonly bowl: StandsPart;
  readonly blocks: readonly SeatBlock[];
  /** Who stands up in the spell each was last asked for: kept, so a full house costs a frame next to nothing. */
  readonly acts: Int8Array;
  readonly spells: Int32Array;
  readonly rolls: Float32Array;
}
type Spot = readonly [number, number, number];
/** A ball round a part of the crowd: the people in the building, or those on their way between it and one house. */
export interface StandsPart { readonly at: Spot; readonly radius: number }
/** The places of one tier between two aisles, by their index, and two of them: in its lowest row and in its highest. */
export interface SeatBlock extends StandsPart { readonly places: readonly number[]; readonly corners: readonly Spot[]; readonly offset: number }
/** Who of a block keeps their place all through one moment of the clock, and who is on the way for some of it. */
interface Moment { readonly moment: number; readonly steady: readonly number[]; readonly astir: readonly number[] }
/** Moments in a minute. Nobody's part in a moment is worked out twice; each block's moments change at a time of their own. */
const MOMENTS = 8;
/** What an eye asks for: the parts it sees, and the blocks it takes whole: those who keep their place, once a moment. */
export interface StandsView { sees(part: StandsPart): boolean; seesPoint?(x: number, y: number, z: number): boolean; whole?(block: SeatBlock, moment: number, people: (emit: EmitSpectator) => void): boolean }
type EmitSpectator = (person: Spectator, seat: AmphitheatreSeat) => void;
function blocksOf(seats: readonly AmphitheatreSeat[]): SeatBlock[] {
  const groups = new Map<string, number[]>();
  seats.forEach((s, i) => { const key = `${s.tier}.${s.bay}`, group = groups.get(key); if (group) group.push(i); else groups.set(key, [i]); });
  return [...groups.values()].map((places, k) => {
    const low = places.reduce((n, i) => (seats[i]!.row < seats[n]!.row ? i : n)), high = places.reduce((n, i) => (seats[i]!.row > seats[n]!.row ? i : n));
    return { ...around(places.map((i) => seats[i]!.at)), places, corners: [seats[low]!.at, seats[high]!.at], offset: (k * 0.618) % 1 };
  });
}
/** The blocks of the house on a day with a show. */
export function seatBlocks(map: CityMap, b: MapBuilding, data?: VenueData): readonly SeatBlock[] { const hours = showHours(data); return hours ? turnsOf(map, b, hours).blocks : []; }
const moments = new WeakMap<SeatBlock, Moment>();
function momentOf(block: SeatBlock, { come, go, about, street, streets }: Turns, minute: number): Moment {
  const moment = Math.floor(minute * MOMENTS + block.offset), hit = moments.get(block);
  if (hit?.moment === moment) return hit;
  const start = (moment - block.offset) / MOMENTS, end = start + 1 / MOMENTS, steady: number[] = [], astir: number[] = [];
  for (const i of block.places) {
    const near = about[i]! + SLACK_MIN, early = (streets[street[i]!]!.lead * M) / WALK_PACE_M;
    if (start - come[i]! >= near && go[i]! - end >= near) steady.push(i);
    else if (end - come[i]! >= -early && go[i]! - start >= -early) astir.push(i);
  }
  const made = { moment, steady, astir };
  moments.set(block, made);
  return made;
}
function around(points: readonly Spot[], pad = 1): StandsPart {
  const low = [0, 1, 2].map((k) => points.reduce((n, p) => Math.min(n, p[k]!), Infinity)), high = [0, 1, 2].map((k) => points.reduce((n, p) => Math.max(n, p[k]!), -Infinity));
  return { at: [(low[0]! + high[0]!) / 2, (low[1]! + high[1]!) / 2, (low[2]! + high[2]!) / 2], radius: Math.hypot(high[0]! - low[0]!, high[1]! - low[1]!, high[2]! - low[2]!) / 2 + pad };
}
/** From one house to an opening: the leg all who live there share, and how far along it the mark is, world units. */
interface Street { readonly way: Way; readonly lead: number; readonly part: StandsPart }
interface Hours { readonly open: number; readonly shut: number; readonly games: number; readonly out: number; readonly end: number }

/** The hours of the day's show, from the schedule. */
export function showHours(data: VenueData = POMPEII_VENUE_DATA): Hours | undefined {
  const entry = (type: string) => data.schedule.find((e) => e.venue === AMPHITHEATRE && e.type === type);
  const gates = entry("gates-open"), games = entry("games"), leave = entry("dispersal");
  return gates && games && leave && { open: gates.startMin, shut: gates.endMin, games: games.startMin, out: leave.startMin, end: leave.endMin };
}

const tables = new WeakMap<MapBuilding, Turns>();
/** Turns are counted where the ways to an opening meet, a crypta door or a landing; the mark lies this far before it. */
const BEFORE = 150 / M;
const lead = (way: Way): number => way.joins - BEFORE;

/** Minutes a seat's way takes, from the way to the first and to the last place of its aisle. */
function walkTimes(map: CityMap, b: MapBuilding, seats: readonly AmphitheatreSeat[], opening: readonly string[]): Float32Array {
  const known = new Map<string, [row: number, minutes: number, row2: number, minutes2: number]>(), first = new Map<string, [AmphitheatreSeat, AmphitheatreSeat]>();
  const key = (s: AmphitheatreSeat, i: number): string => `${opening[i]}.${s.tier}.${s.from}.${s.aisle === undefined ? s.bay : ""}`;
  seats.forEach((s, i) => {
    const pair = first.get(key(s, i));
    if (!pair) first.set(key(s, i), [s, s]);
    else if (s.row < pair[0].row) pair[0] = s;
    else if (s.row > pair[1].row) pair[1] = s;
  });
  const reach = (s: AmphitheatreSeat): number => (s.aisle === undefined ? 0 : aside(s) / WALK_PACE_M);
  const minutes = (s: AmphitheatreSeat): number => { const way = wayToSeat(map, b, s); return wayMinutes(way) - (lead(way) * M) / WALK_PACE_M - reach(s); };
  for (const [name, [low, high]] of first) known.set(name, [low.row, minutes(low), high.row, minutes(high)]);
  return Float32Array.from(seats, (s, i) => {
    const [r0, m0, r1, m1] = known.get(key(s, i))!;
    return m0 + (r1 > r0 ? ((m1 - m0) * (s.row - r0)) / (r1 - r0) : 0) + reach(s);
  });
}
/** Metres from the aisle to a seat along the row. */
const aside = (s: AmphitheatreSeat): number => Math.abs(wrapAngle(s.theta - bayAngles(s.aisle!)[1])) * (25 + s.radialM);

function turnsOf(map: CityMap, b: MapBuilding, hours: Hours): Turns {
  const hit = tables.get(b);
  if (hit) return hit;
  const seats = amphitheatreSeats(map, b), opening = seats.map(openingOf), about = walkTimes(map, b, seats, opening), n = seats.length;
  const come = new Float64Array(n), go = new Float64Array(n);
  const lines = new Map<string, number[]>();
  opening.forEach((o, i) => { const line = lines.get(o); if (line) line.push(i); else lines.set(o, [i]); });
  /** Hands out the minutes at one opening: as wished, or as soon after as the one before is a step on. */
  const queue = (line: readonly number[], wish: (i: number) => number, minutes: Float64Array): void => {
    let last = -Infinity;
    [...line].sort((p, q) => wish(p) - wish(q)).forEach((i) => { minutes[i] = last = Math.max(wish(i), last + GAP_MIN); });
  };
  const free = new Map<string, number>();
  for (const [opening, line] of lines) {
    queue(line, (i) => hours.open + seats[i]!.turn * (hours.shut - hours.open - about[i]! - 1), come);
    free.set(opening, Math.max(...line.map((i) => come[i]!)));
    // The way out: whoever came last goes first, and most go early.
    queue(line, (i) => hours.out + 0.05 + about[i]! + (1 - seats[i]!.turn) ** 1.7 * (hours.end - hours.out - about[i]! - 3), go);
  }
  const next = (o: string): number => { const at = Math.max(hours.shut - LONGEST_WALK_MIN, free.get(o) ?? 0) + 2 * GAP_MIN; free.set(o, at); return at; };
  const streets: Street[] = [], known = new Map<Leg, number>(), street = Uint16Array.from(seats, (s) => {
    const leg = streetOfSeat(map, b, s), at = known.get(leg) ?? streets.length;
    if (at === streets.length) { known.set(leg, at); streets.push({ way: wayOf([leg]), lead: lead(wayToSeat(map, b, s)), part: around(leg.points) }); }
    return at;
  });
  const table = { seats, come, go, about, street, streets, bowl: around(seats.map((s) => s.at), 6), blocks: blocksOf(seats), acts: new Int8Array(n), spells: new Int32Array(n).fill(-2), rolls: Float32Array.from(seats, (s) => hash01(s.base, 7)), sellers: sellersOf(map, b, next, hours.out - 1, lead) };
  tables.set(b, table);
  return table;
}

const MAX_WAYS = 3000;
/** The people who keep their seat, each the same object at every minute they do. */
const settled = new WeakMap<AmphitheatreSeat, Spectator>();
const sitting = (seat: AmphitheatreSeat, index: number): Spectator => {
  let person = settled.get(seat);
  if (!person) settled.set(seat, (person = { index, at: [...seat.at], heading: seat.heading, posture: "seated", activity: "listening", step: seat.step, walled: true }));
  return person;
};
const laid = new WeakMap<MapBuilding, Map<AmphitheatreSeat, Way>>();
/** The way of a seat, kept while people walk it. */
function wayFor(map: CityMap, b: MapBuilding, seat: AmphitheatreSeat): Way {
  let kept = laid.get(b);
  if (!kept) laid.set(b, (kept = new Map()));
  let way = kept.get(seat);
  if (!way) {
    if (kept.size >= MAX_WAYS) for (const old of [...kept.keys()].slice(0, MAX_WAYS / 3)) kept.delete(old);
    kept.set(seat, (way = wayToSeat(map, b, seat)));
  }
  return way;
}

/** Someone in the stands at one minute; the id is `spectatorId` of the place. `index` counts the places of `amphitheatreSeats`. */
export interface Spectator extends Omit<MovingPerson, "id"> {
  readonly index: number;
  /** Sells from a basket on the head. */
  readonly sells?: boolean | undefined;
}

/** How many of the seated stand up: a few at any time, and many for a moment as a pair ends its fight. */
const UP = 0.05, UP_AT_THE_END = 0.38, BOUT_MIN = 15, END_AT = 12.6;
/** Where someone who stands has their feet: on the tread below the seat, this far in front of it. */
const STAND_AHEAD_M = 0.36;

function standsUp({ seats, acts, spells, rolls }: Turns, i: number, minute: number, hours: Hours): "cheer" | "applaud" | undefined {
  if (minute < hours.games || minute >= hours.out || seats[i]!.row === 0) return undefined;
  const into = (minute - hours.games) % BOUT_MIN, end = into > END_AT && into < END_AT + 1.4, spell = end ? 0 : Math.floor(minute / 1.9 + rolls[i]!);
  if (spells[i] !== spell) {
    const roll = hash01(`${i >> 2}.${spell}.up`) * 0.6 + hash01(`${i}.${spell}.up`) * 0.4;
    spells[i] = spell;
    acts[i] = roll < (end ? UP_AT_THE_END : UP * 2.2) ? 1 : 0;
  }
  return acts[i] ? (i % 3 ? "cheer" : "applaud") : undefined;
}

/** Hands every spectator at this minute to `emit`: on the way from a house, sitting, standing up, on the way home.
 * `view` says which parts of the crowd are wanted; nothing is worked out for the others. */
export function spectatorsAt(map: CityMap, b: MapBuilding, minute: number, emit: EmitSpectator, data?: VenueData, view: StandsView = { sees: () => true }): void {
  const hours = showHours(data);
  if (!hours || minute < hours.open - LONGEST_LEAD_MIN || minute > hours.end + LONGEST_WALK_MIN) return;
  const table = turnsOf(map, b, hours), { seats, come, go, about, sellers, streets } = table;
  const bowl = view.sees(table.bowl), walking = minute < hours.games || minute > hours.out, seen = streets.map((s) => view.sees(s.part));
  if (!bowl && !seen.includes(true)) return;
  const toUnits = WALK_PACE_M / M;
  sellers.forEach((s, i) => {
    const spot = sellerAt(s, minute);
    if (spot) emit({ index: seats.length + i, sells: true, ...spot }, s.seat);
  });
  if (!bowl && !walking) return;
  const inPlace = (i: number, to: EmitSpectator): void => {
    const seat = seats[i]!, act = standsUp(table, i, minute, hours);
    if (!act) { to(sitting(seat, i), seat); return; }
    const [x, y, z] = seat.at, out = STAND_AHEAD_M / M;
    to({ index: i, at: [x + Math.cos(seat.heading) * out, y - seat.step, z + Math.sin(seat.heading) * out], heading: seat.heading, activity: act, walled: true }, seat);
  };
  const placeOf = (i: number): void => {
    const since = minute - come[i]!, left = go[i]! - minute, near = about[i]! + SLACK_MIN, seat = seats[i]!;
    if (since < near || left < near) {
      const at = table.street[i]!, { way: street, lead } = streets[at]!, going = left < since, d = (going ? left : since) * toUnits + lead;
      if (d < 0) return;
      if (d <= street.length) {
        const spot = seen[at] ? alongWay(street, d, false, view.seesPoint) : undefined;
        if (spot) emit({ index: i, ...spot, ...(going && { heading: spot.heading + Math.PI, stride: -d }) }, seat);
        return;
      }
      if (!bowl) return;
      const way = wayFor(map, b, seat);
      if (d < way.length) {
        const spot = alongWay(way, going ? way.length - d : d, going, view.seesPoint);
        if (spot) emit({ index: i, ...spot, ...(going && { stride: -d }) }, seat);
        return;
      }
    }
    if (bowl) inPlace(i, emit);
  };
  for (const block of table.blocks) {
    const { moment, steady, astir } = momentOf(block, table, minute);
    for (const i of astir) placeOf(i);
    if (bowl && steady.length && view.sees(block) && !view.whole?.(block, moment, (to) => { for (const i of steady) inPlace(i, to); })) for (const i of steady) inPlace(i, emit);
  }
}
