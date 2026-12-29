// The ground floor of the Colosseum as its opened view shows it: eighty pillars, the walls that run in from them, the great
// stairs, the stairs to the first rank and to the podium, the ring corridors, and the arena wall. The view cuts the walls
// low near the arena and high near the outside. Places follow Golvin's plan; how high each flight climbs is inferred.
import { ancientPaint, type CitySolids } from "../../../shared/layout/index.ts";
import { drawEastHoles, EMPEROR_TRENCH, EAST_HOLES } from "./colosseum-below.ts";
import { inside, masonry, without, type Masonry, type Spot } from "./colosseum-masonry.ts";
import { ARENA_DOORS, axes, BAYS, depthOf, GATE, ovalDepth, ovalPoint, PODIUM, SAND, type ColosseumSite } from "./colosseum-plan.ts";

const PIER = ancientPaint("limestone", "#cfc4b4"), WALLS = ancientPaint("yellowTuff", "#b9a27c"), CUT = ancientPaint("plaster", "#8d5f4a"), FLOOR = ancientPaint("limestone", "#c4b9a9");
const TREAD = ancientPaint("limestone", "#ddd3c4"), RISER = ancientPaint("limestone", "#b3a797"), MARBLE = ancientPaint("whiteMarble", "#e0d9cc"), BRICK = ancientPaint("latericium", "#b0785c");

/** The three rings of pillars, by depth: before the street, between the two outer corridors, and at the head of the walls. */
export const PIER_RINGS = [1.4, 9, 15.1] as const;
/** Where the walls of the great stairs end, and where those of the inner ring begin and end. */
export const STAIR_END = 30.5, INNER_WALLS = [35.6, 43.8] as const, RING_CORRIDOR = 46.8;
/** Small pillars of the four axis corridors. */
const AXIS_PIERS = [20, 24.8, 29.8, 35.4, 39.4, 43.4] as const;
const LANDING = 26.4, MIDDLE = 6.2, UPPER = 12;

/** Great stairs of a quarter, by bays from the short axis. From the street: up to a landing and back over the bay beside it
 *  to the second storey. From the inner corridor: straight up. */
export const STREET_STAIRS = [3, 6, 10, 14, 18] as const, INNER_STAIRS = [4, 8, 12, 16] as const;
export const FIRST_RANK_STAIRS = [3, 7, 11, 16] as const, PODIUM_STAIRS = [7, 11, 19] as const;
/** The walls of a quarter, by the edges between bays: those that shut off a pair of stairs, and those between its flights. */
const FULL_WALLS = [1.5, 3.5, 4.5, 6.5, 7.5, 8.5, 10.5, 11.5, 12.5, 14.5, 15.5, 16.5, 18.5] as const, HALF_WALLS = [2.5, 5.5, 9.5, 13.5, 17.5] as const;
const INNER = [1.5, 2.5, 3.5, 4.5, 5.5, 6.5, 7.5, 8.5, 9.5, 10.5, 11.5, 12.5, 13.5, 14.5, 15.5, 16.5, 17.5, 18.5] as const;

/** The masonry under the podium of a quarter, between its stairs and passages: in bays at the arena, from the short axis. */
const PODIUM_BLOCKS = [[.4, .8], [1.9, 2.2], [3.3, 6.4], [7.5, 8.9], [9.4, 10.6], [11.6, 15.4], [16, 16.6], [17.6, 18.5], [19.3, 19.6]] as const;

/** One quarter: the short axis it counts its bays from, and which way. */
export interface Quarter { readonly axis: number; readonly way: 1 | -1 }
export const QUARTERS: readonly Quarter[] = [GATE.emperor, GATE.giver].flatMap((axis) => ([1, -1] as const).map((way) => ({ axis, way })));

/** A place on the line a wall follows inwards from the pillar at an edge between bays: the walls run square to the outside. */
export function radial({ axis, way }: Quarter, edge: number, depth: number): Spot {
  const bay = axis + way * edge, head = PIER_RINGS[2];
  if (depth <= head) return ovalPoint(bay, depth);
  const [u, v] = ovalPoint(bay, head), { a, b } = axes(head), nu = u / a ** 2 * .93, nv = v / b ** 2, l = Math.hypot(nu, nv);
  let lo = 0, hi = (depth - head) * 1.4;
  for (let i = 0; i < 18; i++) { const mid = (lo + hi) / 2; if (ovalDepth(u - nu / l * mid, v - nv / l * mid) < depth) lo = mid; else hi = mid; }
  return [u - nu / l * lo, v - nv / l * lo];
}

/** How high the view leaves a wall standing at a depth. */
export const cutAt = (depth: number): number => 2.2 + 4.2 * Math.min(1, Math.max(0, (RING_CORRIDOR - depth) / (RING_CORRIDOR - STAIR_END)));

/** The holes in the floor that show what lies below it. */
export const FLOOR_HOLES: readonly (readonly Spot[])[] = [...EAST_HOLES, ...EMPEROR_TRENCH];
const open = (p: Spot): boolean => FLOOR_HOLES.some((hole) => inside(p, hole));

export function drawColosseumGround(m: CitySolids, site: ColosseumSite): void {
  const w = masonry(m, site);
  drawFloor(w);
  for (let edge = .5; edge < BAYS; edge++) for (const depth of PIER_RINGS) {
    const p = ovalPoint(edge, depth), q = ovalPoint(edge, depth + 1);
    w.post(p, [q[0] - p[0], q[1] - p[1]], depth === PIER_RINGS[0] ? 2.45 : 2.2, depth === PIER_RINGS[0] ? 2.7 : 2.4, 0, cutAt(depth), PIER, CUT);
  }
  for (const q of QUARTERS) {
    for (const edge of FULL_WALLS) run(w, q, edge, PIER_RINGS[2] + 1, STAIR_END, 1.25);
    for (const edge of HALF_WALLS) run(w, q, edge, PIER_RINGS[2] + 1, LANDING, 1.25);
    for (const edge of INNER) run(w, q, edge, INNER_WALLS[0], INNER_WALLS[1], .95);
    for (const depth of AXIS_PIERS) { const p = radial(q, .5, depth), e = radial(q, 19.5, depth); for (const at of [p, e]) if (!open(at)) w.post(at, [0, 1], .85, .85, 0, cutAt(depth), PIER, CUT); }
    drawStairs(w, q);
  }
  drawPodium(w);
  drawEastHoles(w);
}

/** A wall along the line of an edge, in pieces, so that it stops at a hole in the floor. */
function run(w: Masonry, q: Quarter, edge: number, from: number, to: number, thick: number): void {
  const pieces = Math.ceil((to - from) / 2.8);
  for (let i = 0; i < pieces; i++) {
    const d0 = from + (to - from) * i / pieces, d1 = from + (to - from) * (i + 1) / pieces, a = radial(q, edge, d0), b = radial(q, edge, d1);
    if (!open([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])) w.wall(a, b, thick, 0, [cutAt(d0), cutAt(d1)], WALLS, CUT);
  }
}

function drawFloor(w: Masonry): void {
  const rings = [0, 4.5, 9, 15.1, 22.8, STAIR_END, 35.6, 43.8, RING_CORRIDOR + .2];
  for (let bay = 0; bay < BAYS; bay++) for (let k = 0; k + 1 < rings.length; k++) {
    const d0 = rings[k]!, d1 = rings[k + 1]!, tile: Spot[] = [ovalPoint(bay - .5, d1), ovalPoint(bay - .5, d0), ovalPoint(bay + .5, d0), ovalPoint(bay + .5, d1)];
    for (const piece of without(tile, FLOOR_HOLES)) w.flat(piece, 0, FLOOR, .95 + ((bay * 5 + k * 3) % 4) * .015);
  }
}

function drawStairs(w: Masonry, q: Quarter): void {
  const mid = (bay: number, depth: number): Spot => { const a = radial(q, bay - .5, depth), b = radial(q, bay + .5, depth); return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
  const wide = (bay: number, depth: number, wall: number): number => { const a = radial(q, bay - .5, depth), b = radial(q, bay + .5, depth); return Math.hypot(a[0] - b[0], a[1] - b[1]) - wall; };
  const climb = (bay: number, from: number, to: number, low: number, high: number, wall = 1.25): void =>
    w.flight(mid(bay, from), mid(bay, to), Math.min(wide(bay, from, wall), wide(bay, to, wall)), low, high, TREAD, RISER);
  for (const bay of STREET_STAIRS) {
    climb(bay, PIER_RINGS[2], LANDING, 0, MIDDLE);
    climb(bay - 1, LANDING, PIER_RINGS[2] + .6, MIDDLE, UPPER);
    const corner = [bay - 1.5, bay + .5].map((edge) => [radial(q, edge, LANDING), radial(q, edge, STAIR_END - .6)] as const);
    w.flat([corner[0]![0], corner[1]![0], corner[1]![1], corner[0]![1]], MIDDLE, TREAD);
    // The wall behind the landing has a door to each of the two bays below it.
    const back = (s0: number, s1: number): void => {
      const a = corner[0]![1], b = corner[1]![1], at = (s: number): Spot => [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s];
      w.wall(at(s0), at(s1), 1.2, 0, cutAt(STAIR_END), WALLS, CUT);
    };
    back(0, .16); back(.34, .66); back(.84, 1);
  }
  for (const bay of INNER_STAIRS) climb(bay, STAIR_END, PIER_RINGS[2] + .6, 0, UPPER);
  for (const bay of FIRST_RANK_STAIRS) if (!open(mid(bay, 39))) climb(bay, INNER_WALLS[0], INNER_WALLS[1] - 1, 0, 5.6, .95);
}

// The wall round the arena with its gates and small doors, the passage of the staff behind it, and the masonry that carries
// the podium, with niches towards the passage and stairs between.
function drawPodium(w: Masonry): void {
  const front = depthOf(PODIUM.front), back = depthOf(PODIUM.front + 1.1), passage = depthOf(27.4), mass = depthOf(30.8);
  const stairs = QUARTERS.flatMap(({ axis, way }) => PODIUM_STAIRS.map((n) => axis + way * n)), PARTS = BAYS * 5;
  const near = (bay: number, places: readonly number[], reach: number): boolean => places.some((p) => Math.abs(((bay - p) % BAYS + BAYS * 1.5) % BAYS - BAYS / 2) < reach);
  for (let i = 0; i < PARTS; i++) {
    const b0 = i / 5, b1 = (i + 1) / 5, a = ovalPoint(b0, (front + back) / 2), b = ovalPoint(b1, (front + back) / 2), mid = (b0 + b1) / 2;
    const door = near(mid, ARENA_DOORS, .22), gate = near(mid, [GATE.dead, GATE.parade], .5);
    w.wall(a, b, 1.1, door ? SAND + 2 : gate ? SAND + 3.4 : SAND, PODIUM.parapet, MARBLE, CUT);
    w.flat([ovalPoint(b0, passage), ovalPoint(b1, passage), ovalPoint(b1, back), ovalPoint(b0, back)], SAND, FLOOR, .8);
    if (!open(ovalPoint(mid, (passage + mass) / 2))) w.flat([ovalPoint(b0, mass), ovalPoint(b1, mass), ovalPoint(b1, passage), ovalPoint(b0, passage)], 0, FLOOR, .9);
  }
  for (const { axis, way } of QUARTERS) for (const [from, to] of PODIUM_BLOCKS) {
    const parts = Math.ceil((to - from) / .45), at = (k: number, depth: number): Spot => ovalPoint(axis + way * (from + (to - from) * k / parts), depth);
    for (let k = 0; k < parts; k++) {
      // Every third piece is a niche towards the passage of the staff.
      const niche = parts > 3 && k % 3 === 1 ? 1 : 0, middle = (passage + mass - niche) / 2;
      if (!open(at(k + .5, middle))) w.wall(at(k, middle), at(k + 1, middle), passage - mass - niche, SAND, 2.2, BRICK, CUT);
    }
  }
  for (const bay of stairs) {
    const from = ovalPoint(bay, mass), to = ovalPoint(bay, passage), wide = ovalPoint(bay + .36, mass);
    if (!open(to)) w.flight(from, to, Math.hypot(wide[0] - from[0], wide[1] - from[1]) * 2, 0, PODIUM.floor, TREAD, RISER);
  }
}
