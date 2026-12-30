// The doors to the seats of the Colosseum in stone, for near eyes: a cutting between the rows with its walls of blocks, the
// landing paved in rows along the seats, the balustrade that keeps people from falling, a marble frame in three bands and
// the passage behind it, whose worn steps go down into the dark. Where the outer wall stands close behind, a wooden door is
// shut instead (colosseum-shut-door.ts). Metres in the door's own frame: x along the row, y over the
// floor, z towards the arena; the cutting reaches back from z = 0.
import { StoneMesh, type P3, type StoneArrays, type StoneFinish } from "../../../shared/three/index.ts";
import { PARAPET } from "../layout/colosseum-stones.ts";

/** How fine a set is made: every block with its rubbed edges, flat blocks, or plain walls. */
export type Fine = 0 | 1 | 2;
export interface Cutting { readonly rise: number; readonly first: number; readonly deep: number }
/** Half the width of a cutting and of the opening at its end, how high that is, and how far back the balustrade begins. */
const HALF = .85, OPEN = .64, HEAD = 2.02, BEGIN = .9, JAMB = .22, LAP = .05;
/** How far under its top the foot of the slab over a door begins, with its field and its coping. */
const OVER = 1.265;
/** What lies under the blocks, seen where one stands a hair higher than the next: how deep, and the light on it. */
const BED = { deep: .006, light: .8 } as const;
const seedOf = (n: number): number => { const s = Math.sin(n * 91.7 + 1.3) * 24634.633; return s - Math.floor(s); };
export type Profile = (readonly [x: number, y: number, open?: number | undefined])[];
export const quad = (...points: P3[]): P3[] => points, all = (n: P3): P3[] => [n, n, n, n];
/** A marble frame from its outer edge to the opening: a leaf moulding, a bead and three bands, each deeper than the last;
 * across, out of the wall, and the light that the cut lets in. */
const frameOf = (wide: number, out: number): Profile =>
  ([[1, 0, .6], [1, 1], [.94, 1], [.91, .92, .75], [.86, .82, .9], [.80, .71, .85], [.76, .57, .75], [.70, .51, .9], [.67, .5], [.5, .5], [.44, .34, .75], [.40, .34], [.27, .34], [.21, .19, .75], [.17, .19], [.03, .19], [0, .15], [0, -.2, .6]] as const).map(([x, y, open]) => [x * wide, y * out, open ?? 1]);
/** The cornice over a door, out of the wall and up, in shares of its height. */
const CORNICE: Profile = [[0, 0, .5], [.12, 0, .6], [.25, .19, .7], [.28, .34, .5], [.62, .37, .6], [.62, .69], [.72, .78, .7], [.81, .9], [.81, 1], [0, 1]];

/** The moulding of the cap stone at the front end of a balustrade, out from the post and up. */
const CAP: Profile = [[-.01, 0, .6], [.008, 0, .6], [.012, .016], [.03, .034, .6], [.05, .062, .8], [.054, .07], [.054, .128], [.046, .142], [.028, .158], [.01, .165]];

/** Slabs in rows along x between two depths, their joints staggered from row to row as masons lay them. */
function paving(m: StoneMesh, fine: Fine, [x0, x1]: readonly [number, number], z0: number, rows: readonly number[], y: number, seed: number, light: (p: P3) => number, long = .82): void {
  let z = z0;
  // The bed of mortar.
  if (fine === 0) { const end = z0 - rows.reduce((sum, deep) => sum + deep, 0), bed = y - BED.deep; m.face([[x0, bed, z0], [x1, bed, z0], [x1, bed, end], [x0, bed, end]], { kind: "plaster", light: ([, up, zz]) => light([(x0 + x1) / 2, up, zz]) * BED.light }, all([0, 1, 0])); }
  rows.forEach((deep, row) => {
    const cuts = [x0]; let x = x0 - long * (.15 + .5 * seedOf(seed + row * 7.3 + (row % 2) * 3));
    while ((x += long * (.8 + .45 * seedOf(seed + row * 3.1 + x))) < x1 - .16) if (x > x0 + .16) cuts.push(x);
    cuts.push(x1);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const s = seedOf(seed + row * 11 + i * 1.7), [tilt, roll] = [(s - .5) * .004, (seedOf(s * 99) - .5) * .004], back = z - deep;
      const at = (a: number, b: number, out: number): P3 => [a, y + out + (a - cuts[i]!) * tilt + (b - back) * roll, z + back - b];
      if (fine < 2) m.slab((a, b, out) => at(a, b, out), cuts[i]!, back, cuts[i + 1]!, z, { kind: "travertine", seed: s, light });
      else m.face([at(cuts[i]!, back, 0), at(cuts[i + 1]!, back, 0), at(cuts[i + 1]!, z, 0), at(cuts[i]!, z, 0)], { kind: "travertine", seed: s, light });
    }
    z -= deep;
  });
}

/** The part of an outline where `over` is not above nothing. */
function cutAt(points: readonly (readonly [number, number])[], over: (p: readonly [number, number]) => number, cut: boolean): readonly (readonly [number, number])[] {
  if (!cut) return points;
  return points.flatMap((p, i) => {
    const q = points[(i + 1) % points.length]!, a = over(p), b = over(q), t = a / (a - b);
    return [...(a <= 0 ? [p] : []), ...((a > 0) !== (b > 0) ? [[p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t] as const] : [])];
  });
}

/** A wall of blocks at x = side * HALF that looks to the middle, course over course until it is hid by the balustrade. */
function cuttingWall(m: StoneMesh, fine: Fine, side: number, { rise, first, deep }: Cutting): void {
  const light = ([, y, z]: P3): number => .62 + .34 * Math.min(1, y / (first - z * rise + .3)) * (1 - .3 * Math.exp((-deep - z) / .5)) - .07 * Math.exp(-Math.max(0, y) / .12);
  const at = (z: number, y: number, out: number): P3 => [side * (HALF - out), y, side > 0 ? z : -z];
  const block = (z0: number, z1: number, y0: number, y1: number, s: number, kind: StoneFinish["kind"]): void => { // z0 < z1, both negative
    const [a, b] = side > 0 ? [z0, z1] : [-z1, -z0], finish: StoneFinish = { kind, seed: s, light }, edge = (z: number): number => Math.min(y1, first - (side > 0 ? z : -z) * rise + (z0 > -BEGIN - .01 ? 9 : .1));
    // A block at the edge is cut slantwise under the balustrade.
    if (fine < 2 && edge(a) === y1 && edge(b) === y1) m.slab(at, a, y0, b, y1, finish);
    else if (Math.max(edge(a), edge(b)) > y0) m.face(cutAt([[a, y0], [b, y0], [b, y1], [a, y1]], ([z, y]) => y - (first - (side > 0 ? z : -z) * rise + .1), y1 > first - .01 && z0 < -BEGIN - .01).map(([z, y]) => at(z, y, 0)), finish);
  };
  // The end of the row stands open on three sides, and closes against the seat beside it.
  const end: StoneFinish = { kind: "marble", seed: .37, light: ([, y]) => .5 + .5 * Math.min(1, y / .3) }, inner = side * HALF, outer = side * (HALF + .04);
  m.face(quad([inner, 0, .004], [inner, 0, -BEGIN], [inner, first + .002, -BEGIN], [inner, first + .002, .004]), end, all([-side, 0, 0]));
  // The row bends away behind it: the end is wide enough to cover where they meet, from the row before it up.
  const cover = side * (HALF + .1);
  m.face(quad([inner, -.06, .004], [cover, -.06, .004], [cover, first + .002, .004], [inner, first + .002, .004]), end, all([0, 0, 1]));
  m.face(quad([cover, -.06, .004], [cover, -.06, -.08], [cover, first + .002, -.08], [cover, first + .002, .004]), end, all([side, 0, 0]));
  m.face(quad([inner, first + .002, .004], [outer, first + .002, .004], [outer, first + .002, -BEGIN], [inner, first + .002, -BEGIN]), end, all([0, 1, 0]));
  // What the post of the balustrade stands on.
  const over = first + BEGIN * rise - .3, post = side * (PARAPET.outer + .02);
  m.face(quad([inner, first - .02, .002 - BEGIN], [post, first - .02, .002 - BEGIN], [post, over, .002 - BEGIN], [inner, over, .002 - BEGIN]), end, all([0, 0, 1]));
  // The core of the wall.
  if (fine === 0) { const back = side * (HALF + BED.deep); m.face(quad([back, 0, -deep], [back, 0, -BEGIN], [back, first + BEGIN * rise + .05, -BEGIN], [back, first + deep * rise + .05, -deep]), { kind: "plaster", light: (p) => light(p) * BED.light }, all([-side, 0, 0])); }
  const high = (first + rise * deep + .1) / 6;
  for (let k = 0; k < 6; k++) {
    const front = -Math.max(BEGIN, (k * high - first - .2) / rise);
    if (fine === 2) { block(-deep, front, k * high, (k + 1) * high, k / 6, "travertine"); continue; }
    for (let z = front, i = 0; z > -deep + .02; i++) {
      const long = (i ? .86 : .5 + .4 * (k % 2)) * (.85 + .4 * seedOf(k * 5 + i * 2.3 + side)), end = z - long < -deep + .3 ? -deep : z - long;
      block(end, z, k * high, (k + 1) * high, seedOf(k * 13 + i * 3 + side * 5), "travertine");
      z = end;
    }
  }
}

/** The balustrade beside a cutting: one slab that climbs with the seats, a foot, a sunk field on both sides and a coping. */
function parapet(m: StoneMesh, fine: Fine, side: number, { rise, first, deep }: Cutting): void {
  const mid = (PARAPET.inner + PARAPET.outer) / 2 - .01, half = (PARAPET.outer - PARAPET.inner) / 2 + .01, y = (z: number): number => first - z * rise;
  const right: Profile = fine === 2 ? [[half, -.34], [half, .82]] : [[half, -.34], [half, .06], [half - .012, .085, .92], [half - .03, .10, .8], [half - .03, .15], [half - .042, .16, .88], [half - .05, .175, .78], [half - .05, .60, .82], [half - .035, .615, .92], [half - .035, .65], [half - .015, .66, .8], [half + .004, .68, .88], [half + .012, .70], [half + .012, .765], [half + .004, .778], [half - .012, .80], [half - .03, .815]];
  const profile: Profile = [...right, ...right.map(([a, b, open]) => [-a, b, open] as const).reverse()], ends = [-BEGIN, -deep], light = ([, h, z]: P3): number => .84 + .16 * Math.min(1, Math.max(0, (h - y(z) + .1) / .8));
  const finish: StoneFinish = { kind: "marble", seed: .5 + side * .3, light }, put = (z: number) => (a: number, b: number): P3 => [side * mid + a, y(z) + b, z];
  m.moulding(profile, ends.map(put), finish, true);
  const cap = put(-BEGIN), inside: P3 = cap(0, .3), n: P3 = [0, 0, 1];
  // A post ends it, as wide as the coping.
  if (fine < 2) for (const [x0, x1, nx] of [[half + .006, half + .006, 1], [-half - .006, -half - .006, -1], [-half - .006, half + .006, 0]] as const) {
    const near = put(-BEGIN + .004), far = put(-BEGIN - .15);
    if (nx) { m.face(quad(near(x0, -.34), far(x0, -.34), far(x0, .67), near(x0, .67)), finish, all([nx, 0, 0])); m.face(quad(far(x0, -.34), far(x0 - nx * .06, -.34), far(x0 - nx * .06, .67), far(x0, .67)), finish, all([0, 0, -1]), [.6, .6, .6, .6]); }
    else m.face(quad(near(x0, -.34), near(x1, -.34), near(x1, .67), near(x0, .67)), finish, all(n));
  }
  // A cap stone lies level on the post, and its moulding turns both corners; the coping climbs out of its back.
  if (fine < 2) {
    const foot = y(-BEGIN) + .665, wide = half + .008, front = -BEGIN + .006, back = -BEGIN - .19, high = CAP.at(-1)![1], corners = [[1, back, 0], [1, front, 1], [-1, front, 1], [-1, back, 0]] as const;
    m.moulding(CAP, corners.map(([s, z, ahead]) => (a: number, b: number): P3 => [side * mid + s * (wide + a), foot + b, z + ahead * a]), finish);
    const x = wide + CAP.at(-1)![0], z = front + CAP.at(-1)![0];
    m.face(quad([side * mid - x, foot + high, z], [side * mid + x, foot + high, z], [side * mid + x, foot + high, back], [side * mid - x, foot + high, back]), finish, all([0, 1, 0]));
    m.face(quad([side * mid - x, foot, back], [side * mid + x, foot, back], [side * mid + x, foot + high, back], [side * mid - x, foot + high, back]), finish, all([0, 0, -1]));
  }
  profile.forEach(([x, h], i) => { const [x1, h1] = profile[(i + 1) % profile.length]!; m.face([inside, cap(x, h), cap(x1, h1)], finish, [n, n, n]); });
}

/** A frame round an opening that stands on y = 0 in the plane z: mitred at its corners, with a cornice over it. */
export function doorFrame(m: StoneMesh, fine: Fine, half: number, head: number, z: number, wide: number, out: number, hood: number, light: (p: P3) => number): void {
  const finish: StoneFinish = { kind: "marble", seed: .21, light }, profile = fine === 2 ? [[wide, 0], [wide, out], [0, out], [0, -.02]] as const : frameOf(wide, out);
  m.moulding(profile, [(x, y) => [-half - x, 0, z + y], (x, y) => [-half - x, head + x, z + y], (x, y) => [half + x, head + x, z + y], (x, y) => [half + x, 0, z + y]], finish);
  if (fine === 2) return;
  const y0 = head + wide, end = half + wide + hood * .3, at = (x: number, [a, b]: Profile[number]): P3 => [x, y0 + b * hood, z + (a > 0 ? out * .4 : -.03) + a * hood];
  m.moulding(CORNICE, [-end, end].map((x) => (a: number, b: number): P3 => at(x, [a, b])), finish, true);
  for (const s of [-1, 1]) CORNICE.forEach((p, i) => { m.face([[s * end, y0 + hood * .5, z], at(s * end, p), at(s * end, CORNICE[(i + 1) % CORNICE.length]!)], finish, [[s, 0, 0], [s, 0, 0], [s, 0, 0]]); });
}

/** What lies behind a door: walls under a round vault, a floor, steps that thousands have worn hollow, and a corridor that
 * takes its light from one side. `head`: how high the opening is, up to where a wall closes the corners over the vault. */
function passage(m: StoneMesh, fine: Fine, half: number, spring: number, head: number, z: number, seed: number, steps: number, flat = 1.05): void {
  const RISE = .19, TREAD = .31, down = steps * RISE, foot = flat + steps * TREAD, deepest = foot + 1.5, drop = (d: number): number => -down * Math.min(1, Math.max(0, (d - flat) / Math.max(.01, steps * TREAD)));
  const dark = ([x, y, zz]: P3): number => { const d = z - zz; return .44 + .32 * Math.exp(-d / 1.9) * (.7 + .3 * Math.min(1, Math.max(0, 1 - (y + .6) / 3))) + .42 * Math.exp(-(((d - deepest) / 1.25) ** 2)) * (.6 + .4 * x / half); };
  const n = fine === 0 ? 10 : 4, arch = Array.from({ length: n + 1 }, (_, i) => [half * Math.cos(i * Math.PI / n), spring + half * .62 * Math.sin(i * Math.PI / n)] as const), ledge = (s: number): Profile => [[s * half, spring - .13], [s * (half - .05), spring - .1, .7], [s * (half - .05), spring - .02], [s * half, spring, .8]], walls: Profile = [[half, -.3], ...ledge(1), ...arch.slice(1, -1), ...ledge(-1).reverse(), [-half, -.3]];
  const inside: StoneFinish = { kind: "plaster", seed, light: dark }, floor: StoneFinish = { kind: "travertine", seed, light: dark }, last = z - deepest, up = all([0, 1, 0]);
  m.moulding([...walls].reverse(), [...new Set([0, flat, foot, deepest])].map((d) => (x: number, y: number): P3 => [x, y + drop(d), z - d]), inside);
  arch.slice(1).forEach(([x1, y1], i) => { const [x0, y0] = arch[i]!; m.face(quad([x1, y1, z], [x0, y0, z], [x0, Math.max(head, y0), z], [x1, Math.max(head, y1), z]), { kind: "plaster", seed, light: .5 }, all([0, 0, 1])); });
  m.face(quad([-half, -down, last], [half, -down, last], [half, -down + spring + .5, last], [-half, -down + spring + .5, last]), inside);
  if (fine === 2) { m.face(quad([-half, 0, z], [half, 0, z], [half, 0, z - flat], [-half, 0, z - flat]), floor); return; }
  paving(m, fine, [-half, half], z, [flat * .52, flat * .48], 0, seed * 50 + 3, dark, .7);
  // Each step is hollow where feet fall: lower in the middle and at its edge.
  const across = fine === 0 ? 8 : 2, hollow = (x: number): number => -.022 * Math.max(0, 1 - (x / (half * .8)) ** 2);
  for (let k = 0; k < steps; k++) for (let i = 0; i < across; i++) {
    const [a, b] = [i, i + 1].map((q) => -half + q * 2 * half / across) as [number, number], y = -(k + 1) * RISE, z0 = z - flat - k * TREAD, z1 = z0 - TREAD;
    m.face(quad([a, y + hollow(a) * .4, z0], [b, y + hollow(b) * .4, z0], [b, y + hollow(b), z1], [a, y + hollow(a), z1]), { ...floor, seed: seedOf(k + seed) }, up);
    // Its front looks down the stairs.
    const over = (x: number): number => y + RISE + (k ? hollow(x) : 0);
    m.face(quad([b, y + hollow(b) * .4, z0], [a, y + hollow(a) * .4, z0], [a, over(a), z0], [b, over(b), z0]), { ...floor, seed: seedOf(k + seed) }, all([0, 0, -1]));
  }
  m.face(quad([-half, -down, z - foot], [half, -down, z - foot], [half, -down, last], [-half, -down, last]), floor, up);
}

/** A door at the end of a cutting through the rows. */
export function cuttingStone(cut: Cutting, fine: Fine): StoneArrays {
  const m = new StoneMesh(), { rise, first, deep } = cut, top = first + rise * deep + PARAPET.high;
  const floor = ([x, , z]: P3): number => 1 - .16 * Math.exp((Math.abs(x) - HALF) / .12) - .16 * Math.exp((-deep - z) / .45);
  if (fine === 2) m.face([[-HALF, .02, 0], [HALF, .02, 0], [HALF, .02, -deep], [-HALF, .02, -deep]], { kind: "travertine", light: .85 });
  // The rows bend and the landing is straight: it laps over the row before it with a worn edge.
  else { paving(m, fine, [-HALF, HALF], LAP, [.62 + LAP, .7, .58, .72, .6, deep - 3.22], .02, 17, floor); m.face(quad([-HALF, -.06, LAP], [HALF, -.06, LAP], [HALF, .021, LAP], [-HALF, .021, LAP]), { kind: "travertine", seed: .3, light: .7 }, all([0, 0, 1])); }
  for (const side of [-1, 1]) { cuttingWall(m, fine, side, cut); parapet(m, fine, side, cut); }
  const z = -deep, shade = ([, y]: P3): number => .55 + .35 * Math.min(1, Math.max(0, y) / 2.2);
  doorFrame(m, fine, OPEN, HEAD, z + .02, HALF - OPEN - .004, .12, .1, shade);
  // The slab over the door joins the two balustrades: two bands where it stands high, a foot, a field and the same coping.
  const y0 = HEAD + .2, y1 = top - OVER, half = (y0 + y1) / 2, bands: Profile = y1 - y0 > .1 ? [[.03, y0], [.03, half - .012], [.036, half, .7], [.04, half], [.04, y1 - .03], [.046, y1 - .022, .7], [.05, y1]] : [[.05, y0]];
  const right: Profile = fine === 2 ? [[.07, y0], [.07, top]] : [...bands, [.05, y1 + .24], [.035, y1 + .26, .7], [.035, y1 + .31], [.02, y1 + .325, .45], [.02, top - .22, .55], [.035, top - .205, .8], [.035, top - .17], [.055, top - .16, .5], [.082, top - .13], [.082, top - .055], [.074, top - .042], [.058, top - .02], [.04, top - .005]];
  const ring: Profile = [...right, [-.2, top - .005], [-.24, top - .04], [-.24, y0]], wide = PARAPET.outer;
  m.moulding(ring, [-wide, wide].map((x) => (a: number, b: number): P3 => [-x, b, z + a]), { kind: "marble", seed: .77, light: ([, y]) => .8 + .2 * Math.min(1, (y - y0) / 1.2) }, true);
  for (const s of [-1, 1]) m.face([[s * wide, y0, z + .05], [s * wide, y0, z - .24], [s * wide, top - .06, z - .24], [s * wide, top - .06, z + .05]], { kind: "marble", seed: .77 }, all([s, 0, 0]));
  // The reveal and its sill: rubbed low in the middle.
  for (const s of [-1, 1]) m.face([[s * OPEN, 0, z + .02], [s * OPEN, 0, z - JAMB], [s * OPEN, HEAD, z - JAMB], [s * OPEN, HEAD, z + .02]], { kind: "marble", seed: .21, light: .6 }, all([-s, 0, 0]));
  m.face([[-OPEN, HEAD, z - JAMB], [OPEN, HEAD, z - JAMB], [OPEN, HEAD, z + .02], [-OPEN, HEAD, z + .02]], { kind: "marble", seed: .21, light: .5 }, all([0, -1, 0]));
  passage(m, fine, .74, 1.62, HEAD + .1, z - JAMB, .4, 6);
  m.face([[-OPEN, 0, z + .05], [OPEN, 0, z + .05], [OPEN, .035, z + .03], [-OPEN, .035, z + .03]], { kind: "marble", seed: .9, light: .6 });
  m.face([[-OPEN, .035, z + .03], [OPEN, .035, z + .03], [OPEN, .03, z - JAMB], [-OPEN, .03, z - JAMB]], { kind: "marble", seed: .9, light: .55 });
  return m.arrays();
}

/** Half the opening of a door in a wall, and how high it is: the wall leaves room for its frame. */
export const GATE = { half: .7, head: 1.84 } as const;
/** A door in the wall behind a walkway. */
export function gateStone(fine: Fine): StoneArrays {
  const m = new StoneMesh(), { half, head } = GATE, z = .06, shade = ([, y]: P3): number => .6 + .35 * Math.min(1, Math.max(0, y) / 1.8);
  doorFrame(m, fine, half, head, z, .165, .085, .075, shade);
  for (const s of [-1, 1]) m.face([[s * half, 0, z], [s * half, 0, -JAMB], [s * half, head, -JAMB], [s * half, head, z]], { kind: "marble", seed: .3, light: .6 }, all([-s, 0, 0]));
  m.face([[-half, head, -JAMB], [half, head, -JAMB], [half, head, z], [-half, head, z]], { kind: "marble", seed: .3, light: .5 }, all([0, -1, 0]));
  m.face([[-half, .02, z], [half, .02, z], [half, .02, -JAMB], [-half, .02, -JAMB]], { kind: "marble", seed: .6, light: .55 });
  passage(m, fine, half + .02, 1.5, head + .05, -JAMB, .6, 0, 1.9);
  return m.arrays();
}
