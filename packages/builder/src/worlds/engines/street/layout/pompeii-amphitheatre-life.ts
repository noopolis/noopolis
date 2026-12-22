// The Amphitheatre's people by the clock: spectators walking in, seated and walking out, the gladiators' procession, and
// pairs fighting while the games run. Attested (Mau 1899 ch. XXX pp. 212 to 226): the procession across the sand from
// one entrance to the other, then fights in pairs; an umpire with a staff and hornblowers, from a painting of a fight;
// the two armatures drawn here. Inferred: hours, how many pairs at once, how long a fight takes and every place on the sand.
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { AMPHITHEATRE_PLAN as P, amphitheatreFrame, mToU, type AmphitheatreFrame } from "./pompeii-amphitheatre-plan.ts";
import { amphitheatreSeats, type AmphitheatreSeat } from "./pompeii-amphitheatre-seats.ts";
import { onGround, wayToSeat } from "./pompeii-amphitheatre-ways-in.ts";
import { alongWay, dressedId, hash01, leg, wayMinutes, wayOf, WALK_PACE_M, type MovingPerson, type VenueCrowd, type VenueShellOf, type Way } from "./pompeii-venue-crowd.ts";
import type { VenueState } from "./pompeii-venue-schedule.ts";
import type { Point3 } from "./street-path-types.ts";

type Emit = (person: MovingPerson) => void;
type UV = readonly [number, number];

/** Longest walk from the street to a seat, minutes: only people this near their hour are looked up. */
export const LONGEST_WALK_MIN = 8;
const MAX_WAYS = 600;
const ways = new WeakMap<MapBuilding, Map<string, Way>>();
function wayFor(map: CityMap, b: MapBuilding, s: AmphitheatreSeat): Way {
  let kept = ways.get(b);
  if (!kept) ways.set(b, (kept = new Map()));
  let way = kept.get(s.id);
  if (!way) {
    if (kept.size >= MAX_WAYS) kept.clear();
    kept.set(s.id, (way = wayToSeat(map, b, s)));
  }
  return way;
}

/** When a spectator sits down, and when they get up: the minute the seat's rank and the entry's filling cross. */
export const sitsAt = (rank: number, startMin: number, endMin: number): number => startMin + ((rank - 0.1) / 0.85) * (endMin - startMin);
export const risesAt = (rank: number, startMin: number, endMin: number): number => startMin + (1 - rank) * (endMin - startMin);

function spectatorsOnTheWay(map: CityMap, b: MapBuilding, minute: number, state: VenueState, rule: string | undefined, emit: Emit): void {
  const e = state.entry;
  if (!e || (rule !== "ramp-up" && rule !== "ramp-down")) return;
  const arriving = rule === "ramp-up";
  for (const s of amphitheatreSeats(map, b)) {
    const hour = arriving ? sitsAt(s.rank, e.startMin, e.endMin) : risesAt(s.rank, e.startMin, e.endMin), since = arriving ? hour - minute : minute - hour;
    if (since < 0 || since > LONGEST_WALK_MIN) continue;
    const way = wayFor(map, b, s), walked = mToU(since * WALK_PACE_M);
    if (since > wayMinutes(way)) continue;
    const spot = alongWay(way, arriving ? way.length - walked : walked, !arriving);
    if (spot) emit({ id: s.id, ...spot });
  }
}

const THRAEX = ["gladiator-thraex"] as const, NET = ["gladiator-retiarius"] as const, STAFF = ["tunica-citizen"] as const, HORNS = ["tunica-poor"] as const;
/** Pairs in the procession, and pairs on the sand at once. */
export const PAIRS = 8, RINGS: readonly UV[] = [[-15, -3], [1, 4], [16, -3]];
const fighter = (pair: number, side: 0 | 1): string => dressedId(`amphitheatre.gladiator.${pair}.${side}`, side ? NET : THRAEX, "man");
let cast: { fighters: string[][]; umpires: string[]; horns: string[] } | undefined;
const players = () => (cast ??= {
  fighters: Array.from({ length: PAIRS }, (_, p) => [fighter(p, 0), fighter(p, 1)]),
  umpires: RINGS.map((_, i) => dressedId(`amphitheatre.umpire.${i}`, STAFF, "man")),
  horns: [0, 1, 2, 3].map((i) => dressedId(`amphitheatre.horn.${i}`, HORNS, "man")),
});

const GATE_U = -62;
/** Places the staff keep during the games: an umpire a step off each pair, the hornblowers by the north entrance. */
const umpireSpot = (i: number): UV => [RINGS[i]![0] + 0.4, RINGS[i]![1] + 3.4];
const hornSpot = (i: number): UV => [-26.5 + (i % 2) * 1.2, (i < 2 ? -1 : 1) * (5.2 + (i % 2) * 1.1)];
const PROCESSION_PACE_M = 34, FILE_GAP_M = 2.3, FILE_V = 0.75;
/** A fight, minutes from one pair's entry to the next, and what of it is spent on the sand. */
export const BOUT_MIN = 15, BOUT_ENDS = 13;

const lines = new WeakMap<MapBuilding, Map<string, Way>>();
function line(f: AmphitheatreFrame, b: MapBuilding, key: string, points: readonly UV[], side = 0): Way {
  let kept = lines.get(b);
  if (!kept) lines.set(b, (kept = new Map()));
  const hit = kept.get(key);
  if (hit) return hit;
  const way = wayOf([leg(onGround(f, points, side))], 2);
  kept.set(key, way);
  return way;
}
const facing = (f: AmphitheatreFrame, from: UV, to: UV): number => { const a = f.at(...from), c = f.at(...to); return Math.atan2(c[1] - a[1], c[0] - a[0]); };
const onSand = (f: AmphitheatreFrame, [u, v]: UV): Point3 => { const [x, z] = f.at(u, v); return [x, f.tunnelFloorY(u, v) + 0.004, z]; };

/** The staff come in at the head of the procession, keep their places through the games and walk off after them. */
function staff(f: AmphitheatreFrame, b: MapBuilding, now: number, ends: number, emit: Emit): void {
  const { umpires, horns } = players();
  const people = [...horns.map((id, i) => ({ id, spot: hornSpot(i), order: i >> 1, side: i % 2 ? 1 : -1, look: [0, 0] as UV })),
    ...umpires.map((id, i) => ({ id, spot: umpireSpot(i), order: 2 + (i >> 1), side: i % 2 ? 1 : -1, look: RINGS[i]! }))];
  for (const p of people) {
    const way = line(f, b, p.id, [[GATE_U, p.side * FILE_V], [-31, p.side * FILE_V], p.spot]);
    const walked = mToU(now * PROCESSION_PACE_M - p.order * FILE_GAP_M), left = mToU((now - ends) * WALK_PACE_M - p.order * FILE_GAP_M);
    const spot = left > 0 ? alongWay(way, left, true) : walked < way.length ? alongWay(way, walked) : undefined;
    if (spot) emit({ id: p.id, ...spot });
    else if (left <= 0 && walked >= way.length) emit({ id: p.id, at: onSand(f, p.spot), heading: facing(f, p.spot, p.look), activity: p.look[0] ? "scanning" : "listening" });
  }
}

function procession(f: AmphitheatreFrame, b: MapBuilding, now: number, emit: Emit): void {
  players().fighters.forEach((pair, i) => pair.forEach((id, side) => {
    const way = line(f, b, `file.${side}`, [[GATE_U, 0], [46, 0], [48.9, 1.2], [50.1, 15]], side ? FILE_V : -FILE_V);
    const spot = alongWay(way, mToU(now * PROCESSION_PACE_M - (4 + i) * FILE_GAP_M));
    if (spot) emit({ id, ...spot, alpha: Math.min(spot.alpha ?? 1, (way.length - (spot.stride ?? 0)) / way.fade) });
  }));
}

/** One pair's turn on the sand: in by the north entrance, a fight of short advances and retreats, out the same way. */
function fight(f: AmphitheatreFrame, b: MapBuilding, ring: number, bout: number, t: number, emit: Emit): void {
  const pair = players().fighters[(bout * RINGS.length + ring) % PAIRS]!, [cu, cv] = RINGS[ring]!, axis = 0.5 + ring * 1.1 + 0.35 * Math.sin(bout);
  pair.forEach((id, k) => {
    const sign = k ? 1 : -1, stand = (reach: number): UV => [cu + Math.cos(axis) * reach * sign, cv + Math.sin(axis) * reach * sign];
    const post = stand(1), way = line(f, b, `fight.${ring}.${k}.${bout}`, [[GATE_U, sign * FILE_V], [-33, sign * FILE_V], post]);
    const into = mToU((t - ring * 0.25) * WALK_PACE_M), out = mToU((t - BOUT_ENDS - ring * 0.12) * WALK_PACE_M);
    if (into < 0) return;
    if (into < way.length || out > 0) {
      const spot = out > 0 ? alongWay(way, out, true) : alongWay(way, into);
      if (spot) emit({ id, ...spot });
      return;
    }
    // Hold, then press forward or give ground: when one advances the other steps back.
    const beat = t * 1.6 + hash01(id) * 0.1 + ring * 0.37, turn = Math.floor(beat), along = beat - turn;
    const place = (n: number): number => (hash01(`${ring}.${bout}.${n}`) - 0.5) * 0.9;
    const from = place(turn), to = place(turn + 1), stepping = along < 0.45, eased = stepping ? along / 0.45 : 1, push = from + (to - from) * eased;
    const at = stand(1 + push * sign);
    emit({ id, at: onSand(f, at), heading: facing(f, at, stand(-1)), ...(stepping ? { stride: 10 - mToU(push * sign) } : { activity: (turn + k) % 2 ? "scanning" : "checking" }) });
  });
}

function performers(f: AmphitheatreFrame, b: MapBuilding, minute: number, state: VenueState, days: { start: number; games: number; end: number }, emit: Emit): void {
  if (minute < days.start || minute > days.end + LONGEST_WALK_MIN) return;
  staff(f, b, minute - days.start, days.end - days.start, emit);
  if (state.phase === "procession") procession(f, b, minute - days.start, emit);
  if (state.phase !== "games") return;
  const bout = Math.floor((minute - days.games) / BOUT_MIN), t = minute - days.games - bout * BOUT_MIN;
  RINGS.forEach((_, ring) => fight(f, b, ring, bout, t, emit));
}

/** The outer wall's top hides the bowl from the street; an oval, as the building is. */
function shell(map: CityMap, b: MapBuilding): VenueShellOf {
  const f = amphitheatreFrame(map, b), a = P.arenaMajorM / 2 + 32.35;
  return [f.cx, f.cz, mToU(a), f.extY + mToU(P.summaParapetTopAboveExtM), f.ux, f.uz, a / (P.arenaMinorM / 2 + 32.35)];
}

export const AMPHITHEATRE_CROWD: VenueCrowd = {
  figures: amphitheatreSeats, shell, density: { ima: 1, media: 1, summa: 1, women: 1 }, actorZone: "arena", closedOnly: true,
  moving(map, b, minute, state, data, emit) {
    spectatorsOnTheWay(map, b, minute, state, data.venues[state.venue]?.fills[state.phase], emit);
    const hour = (type: string) => data.schedule.find((e) => e.venue === state.venue && e.type === type);
    const enter = hour("procession"), games = hour("games");
    if (enter && games) performers(amphitheatreFrame(map, b), b, minute, state, { start: enter.startMin, games: games.startMin, end: games.endMin }, emit);
  },
};
