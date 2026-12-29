// What lies under the sand of the Colosseum: fifteen corridors between walls of tufa and brick, thirty-two lifts at the edge
// and the ramps for scenery in rows, a hall under each end of the long axis, and the tunnels out of the building. Places
// follow Golvin's plan and Beste's survey (76 x 44 m, walls 6 m high); wood, ropes and cages are gone, so they are inferred.
import { ancientPaint, type CitySolids } from "../../../shared/layout/index.ts";
import { masonry, type Masonry, type Spot } from "./colosseum-masonry.ts";
import { ARENA_A, ARENA_B, SAND, type ColosseumSite } from "./colosseum-plan.ts";

const TUFA = ancientPaint("limestone", "#a18d6e"), BRICK = ancientPaint("latericium", "#b0785c"), CUT = ancientPaint("plaster", "#7c5c4d"), EARTH = ancientPaint("plaster", "#8a7a64");
const TREAD = ancientPaint("limestone", "#cfc4b4"), WOOD = ancientPaint("timber", "#8d6a48"), PALE = ancientPaint("timber", "#a98a5c"), IRON = "#3c3833", SAND_PAINT = "#d8bf90";

/** The floor below, the top of its walls, and the half axes of the space the wall round it leaves. */
export const BELOW = SAND - 6.3, WALL_TOP = SAND - .45, HALF_U = 38.06, HALF_V = 22.03;
/** The two oval walls between the round corridors, and the straight ones along the long axis, by half axes and by `v`. */
export const OVAL_WALLS = [[33.2, 17.1], [30.4, 14.2]] as const, STRAIGHT_WALLS = [10.3, 7.9, 4.7, 1.45] as const;
/** The niches of the lifts at the edge, for one quarter. */
export const NICHES: readonly Spot[] = [[4.5, 21], [9.3, 20.3], [14.1, 19.2], [18.7, 17.9], [22.9, 16.3], [27, 13.9], [31, 10.9], [34.2, 7.6]];
/** Middles of the ramps that lift scenery, for one quarter: two of the small rooms of a row each. */
export const RAMPS: readonly Spot[] = Array.from({ length: 5 }, (_, i): Spot => [3.2 + i * 3.6, 9.1]);
export const QUARTER_SIGNS: readonly Spot[] = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
/** All places of a list for one quarter, in the four quarters. */
export const fourfold = (places: readonly Spot[]): readonly Spot[] => QUARTER_SIGNS.flatMap(([su, sv]) => places.map(([u, v]): Spot => [u * su, v * sv]));

/** Holes in the ground floor over the hall and the rooms at the east end, and along the covered passage. */
export const EAST_HOLES: readonly (readonly Spot[])[] = [
  [[42.6, -6.6], [58.3, -11], [61.2, -6.5], [61.2, 6.5], [58.3, 11], [42.6, 6.6]],
  [[61.2, -5], [74.6, -5], [74.6, 5], [61.2, 5]],
];
/** The covered passage in the south, called after Commodus: a stair beside the box, then south-east out of the building. */
export const PASSAGE_STAIR: readonly [Spot, Spot] = [[8.7, 26.7], [19.6, 25.1]], COVERED_PASSAGE: readonly [Spot, Spot] = [[20, 24.9], [29.4, 57]];
export const PASSAGE_TRENCH: readonly (readonly Spot[])[] = [[[8.4, 25.7], [19.6, 24.05], [20.9, 26], [8.7, 27.8]], [[19.2, 25.2], [20.9, 24.7], [26.5, 43.7], [24.8, 44.2]]];

/** How far west the sand still lies on its boards; east of it the view is open. */
export const DECK = -13;

const oval = (a: number, b: number, t: number): Spot => [a * Math.cos(t), b * Math.sin(t)];

export function drawColosseumBelow(m: CitySolids, site: ColosseumSite): void {
  const w = masonry(m, site), SIDES = 72;
  w.flat(Array.from({ length: SIDES }, (_, i) => oval(HALF_U + .4, HALF_V + .4, i / SIDES * Math.PI * 2)), BELOW, EARTH, .9);
  drawEdge(w);
  for (const [a, b] of OVAL_WALLS) {
    for (let i = 0; i < SIDES; i++) {
      const p = oval(a, b, i / SIDES * Math.PI * 2), q = oval(a, b, (i + 1) / SIDES * Math.PI * 2), u = Math.abs(p[0] + q[0]) / 2, v = Math.abs(p[1] + q[1]) / 2;
      // Gaps where the corridors on the axes and those beside the middle run through.
      if (u > 1.2 && v > 1.4 && !(b < 15 && (v > 5.1 && v < 7.6 || v > 5 && u > 25))) w.wall(p, q, .8, BELOW, WALL_TOP, TUFA, CUT);
    }
  }
  for (const [su, sv] of QUARTER_SIGNS) drawRows(w, (u, v) => [u * su, v * sv]);
  for (const s of [1, -1] as const) drawHall(w, s);
  for (const s of [1, -1]) for (const side of [-1, 1]) w.wall([side * 1.6, s * HALF_V], [side * 1.6, s * 30], 1, BELOW, -.95, TUFA);
  drawTunnel(w);
  drawMachines(w);
  drawDeck(w);
}

// The wall round the space, with a niche for each lift, and the sand on its rim.
function drawEdge(w: Masonry): void {
  const all = fourfold(NICHES), SIDES = 160, back = (t: number): Spot => oval(HALF_U, HALF_V, t);
  for (let i = 0; i < SIDES; i++) {
    const t0 = i / SIDES * Math.PI * 2, t1 = (i + 1) / SIDES * Math.PI * 2, tm = (t0 + t1) / 2, [u, v] = back(tm);
    const rim = [oval(HALF_U, HALF_V, t0), oval(ARENA_A, ARENA_B, t0), oval(ARENA_A, ARENA_B, t1), oval(HALF_U, HALF_V, t1)];
    w.flat(rim, SAND, SAND_PAINT, .94);
    if (Math.abs(u) < 1.2 || Math.abs(v) < 5) continue;
    w.wall(back(t0), back(t1), .5, BELOW, SAND - .02, TUFA, CUT);
    const [fu, fv] = oval(HALF_U - 1.2, HALF_V - 1.2, tm);
    if (!all.some(([x, y]) => Math.hypot(x - fu, y - fv) < 1.35)) w.wall(oval(HALF_U - 1.2, HALF_V - 1.2, t0), oval(HALF_U - 1.2, HALF_V - 1.2, t1), 2, BELOW, WALL_TOP, TUFA, CUT);
  }
}

// The straight rows of a quarter: two rows of small rooms for machines, with the corridor for the cages between them.
function drawRows(w: Masonry, at: (u: number, v: number) => Spot): void {
  const [outer, wall, inner, axis] = STRAIGHT_WALLS, wallOf = (u0: number, v0: number, u1: number, v1: number, thick: number, paint = TUFA): void => { w.wall(at(u0, v0), at(u1, v1), thick, BELOW, WALL_TOP, paint, CUT); };
  wallOf(1.3, outer, 18.8, outer, .5, BRICK);
  wallOf(1.2, wall, 24.3, wall, .55);
  wallOf(1.1, inner, 24.3, inner, .75);
  for (let i = 0; i <= 10; i++) wallOf(1.5 + i * 1.72, outer, 1.5 + i * 1.72, wall, .4, BRICK);
  for (let i = 0; i <= 11; i++) { wallOf(1.4 + i * 1.8, inner, 1.4 + i * 1.8, axis + .5, .5); w.post(at(1.4 + i * 1.8, axis), [1, 0], .8, 1, BELOW, WALL_TOP, TUFA, CUT); }
  for (const u of [24.2, 27, 29.4, 31.4, 33.2]) w.post(at(u, axis), [1, 0], .7, 1.1, BELOW, WALL_TOP, TUFA, CUT);
  for (const u of [7.7, 10.6]) wallOf(u, outer, u, 14.2 * Math.sqrt(1 - (u / 30.4) ** 2), .3, BRICK);
}

// Under the gate at one end: walls that open out from the arena, posts along two passages, and stairs up. In the east,
// rooms and a tunnel lead on to the school of the gladiators.
function drawHall(w: Masonry, s: 1 | -1): void {
  const at = (u: number, v: number): Spot => [u * s, v], TOP = -.95, HALL: Spot[] = [at(35, -5), at(58.5, -15.2), at(61.6, -6.5), at(61.6, 6.5), at(58.5, 15.2), at(35, 5)];
  w.flat(HALL, BELOW + .01, EARTH, .85);
  if (s === 1) w.flat([at(61.6, -5.2), at(75, -5.2), at(75, 5.2), at(61.6, 5.2)], BELOW + .01, EARTH, .85);
  for (const k of [-1, 1]) {
    const wall = (u0: number, v0: number, u1: number, v1: number, thick: number): void => { w.wall(at(u0, v0 * k), at(u1, v1 * k), thick, BELOW, TOP, TUFA, CUT); };
    wall(35.4, 5.9, 58.6, 16.1, 1.8); wall(59.6, 14.8, 62.4, 6.5, 2.2); wall(62.4, 6.6, 62.4, 1.9, 1.7);
    wall(37.4, 2.3, 42.3, 3.6, 1.1); wall(46.8, 6, 51.6, 8, 1.6); wall(51.7, 2.2, 51.7, 7.4, 1.1); wall(56.6, 1.9, 56.6, 8.6, 1.7);
    for (const [u, v] of [[38.5, 4.6], [43.9, 6.5], [48.5, 8], [51.3, 9], [53.9, 10], [56.2, 10.7]] as const) w.post(at(u, v * k), [1, 0], .6, .6, BELOW, TOP, TREAD);
    w.flight(at(43.4, 3.3 * k), at(48.6, 3.3 * k), 2.2, BELOW, -1.4, TREAD, BRICK);
    if (s === 1) { wall(62.6, 6, 75, 6, 1.6); wall(67.3, 1.8, 67.3, 5.4, 1.4); wall(74.3, 1.8, 74.3, 5.4, 1.5); wall(75, 2.7, 96, 2.7, 1.1); }
  }
}

/** The walls of the covered passage and the light that falls into the open part of it. */
function drawTunnel(w: Masonry): void {
  const [a, b] = COVERED_PASSAGE, l = Math.hypot(b[0] - a[0], b[1] - a[1]), nu = (b[1] - a[1]) / l * 1.05, nv = -(b[0] - a[0]) / l * 1.05, FLOOR = -3.9;
  for (const k of [-1, 1]) w.wall([a[0] + nu * k, a[1] + nv * k], [b[0] + nu * k, b[1] + nv * k], .5, FLOOR, -.02, TUFA);
  w.flat([[a[0] - nu, a[1] - nv], [a[0] + nu, a[1] + nv], [b[0] + nu, b[1] + nv], [b[0] - nu, b[1] - nv]], FLOOR, TREAD, .9);
  const [top, foot] = PASSAGE_STAIR;
  w.flight([foot[0] - 1, foot[1] + .15], [top[0] + .8, top[1] - .1], 1.8, FLOOR, 0, TREAD, BRICK);
  for (const k of [-1, 1]) w.wall([top[0], top[1] + k * 1.15], [foot[0] + 1, foot[1] + k * 1.15], .4, FLOOR, -.02, TUFA);
}

// Lifts in the niches with a drum that four men turn, ramps on hinges with their weights, and cages in the corridors.
function drawMachines(w: Masonry): void {
  fourfold(NICHES).forEach(([u, v], i) => {
    const l = Math.hypot(u, v), e: Spot = [u / l, v / l], n: Spot = [-e[1], e[0]], at = (a: number, b: number): Spot => [u + e[0] * a + n[0] * b, v + e[1] * a + n[1] * b], up = BELOW + [0, 2.4, 4.6][i % 3]!;
    for (const a of [-.62, .62]) for (const b of [-.62, .62]) w.post(at(a, b), e, .14, .14, BELOW, SAND - .1, WOOD);
    for (const h of [up, up + 1.35]) w.flat([at(-.55, -.55), at(.55, -.55), at(.55, .55), at(-.55, .55)], h, PALE);
    for (const b of [-.5, -.17, .17, .5]) for (const a of [-.5, .5]) w.post(at(a, b), e, .05, .05, up, up + 1.35, IRON);
    w.post(at(-2.1, 0), e, .34, .34, BELOW, BELOW + 1.9, WOOD);
    for (const b of [-1, 1]) w.wall(at(-2.1, 0), at(-2.1, b), .09, BELOW + 1.05, BELOW + 1.15, PALE);
  });
  fourfold(RAMPS).forEach(([u, v], i) => {
    const s = Math.sign(v), down = i % 2 ? SAND - .1 : SAND - 3.9, hinge = v - s * .95, end = v + s * 1.05;
    w.plate([[u - 1.55, hinge], [u + 1.55, hinge], [u + 1.55, end], [u - 1.55, end]], [SAND - .1, SAND - .1, down, down], PALE);
    for (const side of [-1.62, 1.62]) w.wall([u + side, hinge], [u + side, end], .14, SAND - .45, SAND - .3, WOOD);
    w.wall([u - 1.4, end + s * .05], [u + 1.4, end + s * .05], .4, BELOW + 1.5, BELOW + 1.9, WOOD);
  });
  for (const [u, v] of fourfold([[5, 6.3], [12.5, 6.3], [20, 6.3]])) {
    w.flat([[u - 1, v - .6], [u + 1, v - .6], [u + 1, v + .6], [u - 1, v + .6]], BELOW + .3, WOOD);
    w.flat([[u - 1, v - .6], [u + 1, v - .6], [u + 1, v + .6], [u - 1, v + .6]], BELOW + 1.6, WOOD);
    for (let k = 0; k <= 5; k++) for (const side of [-.57, .57]) w.post([u - .95 + k * .38, v + side], [1, 0], .05, .05, BELOW, BELOW + 1.6, IRON);
  }
}

// The west part of the arena as it was in use: sand on boards on beams.
function drawDeck(w: Masonry): void {
  const edge = Math.acos(DECK / HALF_U), n = 28, half = HALF_V * Math.sin(edge), sand = Array.from({ length: n + 1 }, (_, i) => oval(HALF_U, HALF_V, edge + (Math.PI * 2 - edge * 2) * i / n));
  w.flat(sand, SAND, SAND_PAINT, 1);
  w.wall([DECK, -half], [DECK, half], .3, SAND - .3, SAND - .01, PALE);
  for (let v = -20; v <= 20; v += 2.5) w.wall([DECK - 1, v], [DECK + 1.4 + (Math.abs(v * 7) % 3) * .6, v], .3, SAND - .62, SAND - .3, WOOD);
}

/** The edges of the holes in the ground floor: the thickness of its paving. */
export function drawEastHoles(w: Masonry): void {
  for (const hole of [...EAST_HOLES, ...PASSAGE_TRENCH]) hole.forEach((a, i) => { w.wall(a, hole[(i + 1) % hole.length]!, .06, -.9, 0, TREAD); });
}
