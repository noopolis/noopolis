// Everybody of the show with ships and where each is at a second of it, in metres along the axes of the arena: twelve
// rowers, a helmsman, a trumpeter and four fighters on each of the eight ships, and the men of the arena who leave the
// sand before the water comes. Nobody is lost: who jumps off a struck ship swims to an open door in the wall and climbs out.
import { depthOf, ovalPoint, PODIUM, SAND } from "./colosseum-plan.ts";
import { SHIPS, shipAt, STRIKE, BOUND, type Ship, type ShipAt } from "./colosseum-ships-course.ts";
import { eased, HULL, SHOW, waterAt } from "./colosseum-ships-plan.ts";

export type Job = "row" | "steer" | "horn" | "fight" | "staff";
export type Doing = "row" | "steer" | "horn" | "watch" | "fence" | "cheer" | "jump" | "swim" | "climb" | "walk";
export interface Hand { readonly id: string; readonly job: Job; readonly ship: number; /** Which of its job, the left side first. */ readonly n: number }
export interface HandAt {
  readonly doing: Doing;
  /** On board: metres in the ship's own measure, and how the body is turned from the bow. */
  readonly aboard?: { readonly ship: number; readonly at: readonly [number, number, number]; readonly turn: number };
  /** Not on board: metres along the axes, the height of the feet (of the waterline for a swimmer), and the heading. */
  readonly at?: readonly [u: number, v: number, h: number]; readonly heading?: number;
  /** Metres walked or swum. */
  readonly gone?: number;
}

export const HANDS: readonly Hand[] = [
  ...SHIPS.flatMap(({ id }): Hand[] => ([["row", HULL.oars * 2], ["steer", 1], ["horn", 1], ["fight", 4]] as const).flatMap(([job, count]) => Array.from({ length: count }, (_, n) => ({ id: `ship.${id}.${job}.${n}`, job, ship: id, n })))),
  ...Array.from({ length: 8 }, (_, n): Hand => ({ id: `arena.staff.${n}`, job: "staff", ship: -1, n })),
];
/** The doors that stand open for the swimmers and the staff, as bays. */
export const OPEN_DOORS: readonly number[] = [75, 69.2, 35, 29.2];
/** Who leaves a struck ship: the rowers of its left side, which lies away from the ram, and two of its fighters. */
export const jumps = ({ job, ship, n }: Hand): boolean => SHIPS[ship]?.role === "struck" && (job === "row" ? n < HULL.oars : job === "fight" && n < 2);

/** Places on the decks: the helmsman's, the trumpeter's and the fighters' at the bow. */
const DECK = .72, STERN: Readonly<Record<"steer" | "horn", readonly [number, number, number]>> = { steer: [-4.62, DECK, 0], horn: [-3.75, DECK, .15] };
const BOW: readonly (readonly [number, number, number])[] = [[4.6, DECK, -.2], [4.35, DECK, .4], [3.55, DECK, -.55], [3.5, DECK, .5]];
/** Two of a boarded ship's fighters guard its stern, where the others come over. */
const GUARD: typeof BOW = [[-5.02, DECK, .18], [-4.05, DECK, .62]];
/** Where the two that go over stand on the other ship: at its stern. */
const OVER: readonly (readonly [number, number, number])[] = [[-3.8, DECK, -.68], [-4.64, DECK, -.5]];
const SWIM = .95, WALK = 1.5;

/** A place on board as metres along the axes. */
export function onBoard(s: ShipAt, [x, y, z]: readonly [number, number, number], water: number): readonly [number, number, number] {
  const c = Math.cos(s.heading), n = Math.sin(s.heading), side = y * Math.sin(s.list) + z * Math.cos(s.list), h = y * Math.cos(s.list) - z * Math.sin(s.list) - s.sunk;
  return [s.u + x * c - side * n, s.v + x * n + side * c, water + h];
}

/** Where somebody of the show is at this second; undefined once out of sight behind a door or in a dock. */
export function handAt(hand: Hand, t: number): HandAt | undefined {
  if (hand.job === "staff") return staffAt(hand, t);
  const ship = SHIPS[hand.ship]!, s = shipAt(ship, t), since = t - SHOW.fight - ship.late;
  if (jumps(hand) && t > leaves(hand, ship)) return overboard(hand, ship, t);
  if (!s) return undefined;
  if (hand.job === "row") {
    const side = hand.n < HULL.oars ? -1 : 1;
    return { doing: ship.role === "struck" && since > STRIKE ? "watch" : "row", aboard: { ship: ship.id, at: [0, 0, side], turn: Math.PI } };
  }
  if (hand.job !== "fight") {
    const calls = hand.job === "horn" && (Math.abs(t - SHOW.fight + 3) < 3 || Math.abs(t - SHOW.leave) < 3);
    return { doing: hand.job === "steer" ? "steer" : calls ? "horn" : "watch", aboard: { ship: ship.id, at: STERN[hand.job], turn: 0 } };
  }
  return fighterAt(hand, ship, t);
}

function fighterAt({ n }: Hand, ship: Ship, t: number): HandAt {
  // Each pair begins at its own time; all of them end together.
  const signal = t - SHOW.fight, since = signal - ship.late;
  const bound = ship.role === "boards" || ship.role === "boarded", from = BOUND + 3, till = 60, own = ship.role === "boarded" && n > 1 ? GUARD[n - 2]! : BOW[n]!;
  // Fighters face the other ship: it lies on the left of both.
  if (bound && since > BOUND - 4 && signal < 64) {
    const over = ship.role === "boards" && n < 2 ? Math.min(eased(clamp((since - from - n) / 2.2)), eased(clamp((till - signal - n) / 2.2))) : 0;
    if (over > 0) {
      const a = shipAt(ship, t)!, b = shipAt(SHIPS[ship.foe]!, t)!, p = onBoard(a, own, 0), q = onBoard(b, OVER[n]!, 0);
      if (over < 1) return { doing: "walk", at: [p[0] + (q[0] - p[0]) * over, p[1] + (q[1] - p[1]) * over, (waterAt(t) ?? 0) + p[2] + (q[2] - p[2]) * over + Math.sin(over * Math.PI) * .45], heading: Math.atan2(q[1] - p[1], q[0] - p[0]) + (signal > till - 6 ? Math.PI : 0), gone: over * 3 };
      return { doing: "fence", aboard: { ship: ship.foe, at: OVER[n]!, turn: Math.PI / 2 } };
    }
    return { doing: since < from ? "watch" : signal > till ? "cheer" : "fence", aboard: { ship: ship.id, at: own, turn: -Math.PI / 2 } };
  }
  return { doing: ship.role === "rams" && since > STRIKE + 2 && since < STRIKE + 14 ? "cheer" : "watch", aboard: { ship: ship.id, at: own, turn: 0 } };
}

const clamp = (x: number): number => Math.min(1, Math.max(0, x));

/** Seconds of the leap and of the climb through a door, and between two men at one door. */
const LEAP = 1.1, CLIMB = 2.4, APART = 2.8;
interface Swim { readonly begin: number; readonly from: readonly [number, number, number]; readonly into: readonly [number, number, number]; readonly bay: number; readonly door: readonly [u: number, v: number]; readonly long: number; due: number }
const swims = new Map<number, ReadonlyMap<Hand, Swim>>();
/** The way of everybody who leaves this ship: they come to a door one after the other, who is behind swims slower. */
function swimsOf(ship: Ship): ReadonlyMap<Hand, Swim> {
  const known = swims.get(ship.id);
  if (known) return known;
  const all = new Map(HANDS.filter((hand) => hand.ship === ship.id && jumps(hand)).map((hand): [Hand, Swim] => {
    // From the bench over the side, a fighter from where he stands.
    const begin = leaves(hand, ship), from = hand.job === "row" ? [2.12 - hand.n * .95, 1.1, -1.2] as const : BOW[hand.n]!, s = shipAt(ship, begin)!, into = onBoard({ ...s, list: 0, sunk: 0 }, [from[0] + (hand.n % 2) * .5, 0, -3.4], 0);
    const bay = OPEN_DOORS[(ship.fleet ? 0 : 2) + (hand.n + (hand.job === "fight" ? 1 : 0)) % 2]!, [u, v] = ovalPoint(bay, depthOf(PODIUM.front - .5)), long = Math.hypot(u - into[0], v - into[1]);
    return [hand, { begin, from: onBoard(s, from, 0), into, bay, door: [u, v], long, due: begin + LEAP + long / SWIM }];
  }));
  for (const bay of OPEN_DOORS) [...all.values()].filter((swim) => swim.bay === bay).sort((a, b) => a.due - b.due).forEach((swim, k, line) => { if (k) swim.due = Math.max(swim.due, line[k - 1]!.due + APART); });
  swims.set(ship.id, all);
  return all;
}
/** The second at which a man leaves a struck ship. */
const leaves = (hand: Hand, ship: Ship): number => SHOW.fight + ship.late + STRIKE + 2.5 + hand.n * .55 + (hand.job === "fight" ? .3 : 0);

/** Off the high side with a jump, a swim to an open door, and out of the water there. */
function overboard(hand: Hand, ship: Ship, t: number): HandAt | undefined {
  const { begin, from: p, into: q, bay, door, long, due } = swimsOf(ship).get(hand)!, since = t - begin, water = waterAt(t);
  if (water === undefined) return undefined;
  if (since < LEAP) { const k = since / LEAP; return { doing: "jump", at: [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, water + p[2] + (-.5 - p[2]) * k + k * (1 - k) * 2.6], heading: Math.atan2(q[1] - p[1], q[0] - p[0]) }; }
  const way = [door[0] - q[0], door[1] - q[1]] as const, share = (since - LEAP) / (due - begin - LEAP), to = Math.atan2(way[1], way[0]);
  if (share < 1) return { doing: "swim", at: [q[0] + way[0] * share, q[1] + way[1] * share, water], heading: to, gone: share * long };
  const k = (t - due) / CLIMB;
  if (k >= 1) return undefined;
  const end = ovalPoint(bay, depthOf(PODIUM.front + .9)), up = eased(clamp(k * 1.6)), into = clamp(k * 2 - 1);
  return { doing: "climb", at: [door[0] + (end[0] - door[0]) * into, door[1] + (end[1] - door[1]) * into, water - 1.05 + (SAND - water + 1.05) * up], heading: to, gone: into };
}

/** The staff of the arena walk off the sand by the open doors before the first board goes. */
function staffAt({ n }: Hand, t: number): HandAt | undefined {
  const bay = OPEN_DOORS[n % 4]!, out = 5.2 + (n >> 2) * 1.1, [u0, v0] = ovalPoint(bay + (n < 4 ? -.35 : .35), depthOf(PODIUM.front - out)), [u1, v1] = ovalPoint(bay, depthOf(PODIUM.front + .6)), long = Math.hypot(u1 - u0, v1 - v0), gone = Math.max(0, t - .3) * WALK;
  if (t < 0 || gone >= long) return undefined;
  return { doing: "walk", at: [u0 + (u1 - u0) * gone / long, v0 + (v1 - v0) * gone / long, SAND], heading: Math.atan2(v1 - v0, u1 - u0), gone };
}
