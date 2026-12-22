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
import { openingOf, wayToSeat } from "./pompeii-amphitheatre-ways-in.ts";
import { alongWay, hash01, WALK_PACE_M, wayMinutes, type MovingPerson, type Way } from "./pompeii-venue-crowd.ts";
import { AMPHITHEATRE, POMPEII_VENUE_DATA, type VenueData } from "./pompeii-venue-schedule.ts";

/** Longest walk from the street to a seat, minutes. */
export const LONGEST_WALK_MIN = 8;
/** Metres between two people who follow each other through an opening. */
export const FILE_GAP_M = 1.05;
const GAP_MIN = FILE_GAP_M / WALK_PACE_M;
/** The length of a way is known before it is laid, to within this many minutes. */
const SLACK_MIN = 0.6;

interface Turns {
  readonly seats: readonly AmphitheatreSeat[];
  /** The minute each steps into view at the outer end of the way, coming, and out of it, going. */
  readonly come: Float64Array;
  readonly go: Float64Array;
  /** About how long each walks, minutes. */
  readonly about: Float32Array;
  readonly sellers: readonly Seller[];
}
interface Hours { readonly open: number; readonly shut: number; readonly games: number; readonly out: number; readonly end: number }

/** The hours of the day's show, from the schedule. */
export function showHours(data: VenueData = POMPEII_VENUE_DATA): Hours | undefined {
  const entry = (type: string) => data.schedule.find((e) => e.venue === AMPHITHEATRE && e.type === type);
  const gates = entry("gates-open"), games = entry("games"), leave = entry("dispersal");
  return gates && games && leave && { open: gates.startMin, shut: gates.endMin, games: games.startMin, out: leave.startMin, end: leave.endMin };
}

const tables = new WeakMap<MapBuilding, Turns>();
/** Turns are counted where the two flights to a landing meet; this far before it, more than either is long, people step into view. */
const BEFORE = 170 / M;
const lead = (way: Way): number => (way.joins === undefined ? 0 : way.joins - BEFORE);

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
  const table = { seats, come, go, about, sellers: sellersOf(map, b, next, hours.out - 1, lead) };
  tables.set(b, table);
  return table;
}

const MAX_WAYS = 1500;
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

function standsUp(seat: AmphitheatreSeat, i: number, minute: number, hours: Hours): "cheer" | "applaud" | undefined {
  if (minute < hours.games || minute >= hours.out || seat.row === 0) return undefined;
  const into = (minute - hours.games) % BOUT_MIN, end = into > END_AT && into < END_AT + 1.4, spell = end ? 0 : Math.floor(minute / 1.9 + hash01(seat.base, 7));
  const roll = hash01(`${i >> 2}.${spell}.up`) * 0.6 + hash01(`${i}.${spell}.up`) * 0.4;
  return roll < (end ? UP_AT_THE_END : UP * 2.2) ? (i % 3 ? "cheer" : "applaud") : undefined;
}

/** Hands every spectator in view at this minute to `emit`: walking in, sitting, standing up, walking out. */
export function spectatorsAt(map: CityMap, b: MapBuilding, minute: number, emit: (person: Spectator, seat: AmphitheatreSeat) => void, data?: VenueData): void {
  const hours = showHours(data);
  if (!hours || minute < hours.open || minute > hours.end + LONGEST_WALK_MIN) return;
  const { seats, come, go, about, sellers } = turnsOf(map, b, hours);
  sellers.forEach((s, i) => {
    const spot = minute < s.come ? undefined : sellerAt(s, minute);
    if (spot) emit({ index: seats.length + i, sells: true, ...spot }, s.seat);
  });
  for (let i = 0; i < seats.length; i++) {
    const since = minute - come[i]!, left = go[i]! - minute;
    if (since < 0 || left < 0) continue;
    const seat = seats[i]!, near = about[i]! + SLACK_MIN;
    if (since < near || left < near) {
      const going = left < since, way = wayFor(map, b, seat), d = ((going ? left : since) * WALK_PACE_M) / M + lead(way);
      if (d < way.length) {
        const spot = alongWay(way, going ? way.length - d : d, going);
        if (spot) emit({ index: i, ...spot }, seat);
        continue;
      }
    }
    const act = standsUp(seat, i, minute, hours);
    if (!act) { emit(sitting(seat, i), seat); continue; }
    const [x, y, z] = seat.at, out = STAND_AHEAD_M / M;
    emit({ index: i, at: [x + Math.cos(seat.heading) * out, y - seat.step, z + Math.sin(seat.heading) * out], heading: seat.heading, activity: act, walled: true }, seat);
  }
}
