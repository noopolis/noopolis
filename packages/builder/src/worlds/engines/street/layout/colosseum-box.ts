// The two boxes on the short axis: the emperor's, and opposite it the one of the giver of the games. The excavators' study
// of 2022 gives the platform, 10.5 by 4.1 m and higher than the senators, marble on all of it, and a door between two
// grated openings below; a report of 1813 saw a porch of three bays with two small columns and a finely carved gable, the
// same in both. Curtains are attested for Nero. How it all looked together, the seats and the colours are inferred.
import { ancientPaint, citySolids, type CitySolids, type Material } from "../../../shared/layout/index.ts";
import { facing } from "./city-landmark-kit.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { CLEAR } from "./colosseum-place.ts";
import { BOX, boxSeats, depthOf, GATE, PODIUM, SAND, type ColosseumSite } from "./colosseum-plan.ts";
import type { Point3 } from "./street-path-types.ts";

const MARBLE = ancientPaint("whiteMarble", "#eae4d9"), SHADE = ancientPaint("whiteMarble", "#cfc7b9"), YELLOW = ancientPaint("whiteMarble", "#c99a52"), PORPHYRY = ancientPaint("whiteMarble", "#6f3a40");
const GREEN = ancientPaint("whiteMarble", "#5d7363"), GILT = ancientPaint("plaster", "#c99a3c"), IVORY = ancientPaint("whiteMarble", "#efe4c8"), DARK = "#2b241d", GRATE = ancientPaint("plaster", "#6d5a3a"), OAK = ancientPaint("timber", "#6d4f36");
/** The cloth, its border, and the colour of the columns, for the emperor and for the giver of the games. */
const DRESS = { emperor: ["#6a2450", "#c79a40", PORPHYRY], giver: ["#a8443a", "#dcc9a0", YELLOW] } as const;
const FLOOR = BOX.floor, HEAD = FLOOR + 3.5, EAVE = HEAD + .75, RIDGE = EAVE + 1.35, POST = BOX.half - .28, COLUMN = 1.75;
/** How far the front stands out before the bent wall of the arena, metres. */
const FACE = .48;
/** The door below the platform: half its width, with its frame, and its height. */
const DOOR = { half: .55, frame: .8, high: 2 } as const;
/** The posts and columns of the porch, from one side to the other. */
const PORCH = [-POST, -COLUMN, COLUMN, POST] as const;

/** Places in the box: `s` metres along its front, `r` metres in from the arena wall, `h` the height. */
type Place = (s: number, r: number, h: number) => Point3;
interface Box { readonly m: CitySolids; readonly p: Place; readonly light: number; readonly front: readonly [number, number]; readonly own: boolean }

function boxOf(m: CitySolids, site: ColosseumSite, own: boolean): Box {
  const bay = own ? GATE.emperor : GATE.giver, [nx, nz] = site.outward(bay);
  const p: Place = (s, r, h) => { const [x, y, z] = site.at(bay, depthOf(PODIUM.front), h); return [x + (nx * r - nz * s) / CITY_UNIT, y, z + (nz * r + nx * s) / CITY_UNIT]; };
  return { m, p, light: facing([-nx, -nz]), front: [-nx, -nz], own };
}

export function drawBoxes(m: CitySolids, site: ColosseumSite): void {
  for (const own of [true, false]) {
    const box = boxOf(m, site, own);
    drawBase(box); drawPorch(box); drawRoof(box); drawSeats(box);
    for (let i = 0; i < 3; i++) drawCurtains(box, PORCH[i]!, PORCH[i + 1]!);
  }
}

/** The carved capitals of the porch, for near eyes. */
export function boxCapitals(site: ColosseumSite): readonly { readonly at: Point3; readonly front: readonly [number, number] }[] {
  return [true, false].flatMap((own) => { const { p, front } = boxOf(citySolids(), site, own); return [-COLUMN, COLUMN].map((s) => ({ at: p(s, .3, HEAD - .5), front })); });
}

/** `open`: without the side to the arena, for one with slabs let into it. */
function block({ m, p, light }: Box, s0: number, s1: number, r0: number, r1: number, h0: number, h1: number, paint: Material, open = false): void {
  m.face([p(s0, r0, h1), p(s1, r0, h1), p(s1, r1, h1), p(s0, r1, h1)], paint, 1);
  m.face([p(s0, r0, h0), p(s1, r0, h0), p(s1, r1, h0), p(s0, r1, h0)], paint, .55);
  if (!open) m.face([p(s0, r0, h0), p(s1, r0, h0), p(s1, r0, h1), p(s0, r0, h1)], paint, light);
  m.face([p(s0, r1, h0), p(s1, r1, h0), p(s1, r1, h1), p(s0, r1, h1)], paint, light * .9);
  for (const s of [s0, s1]) m.face([p(s, r0, h0), p(s, r1, h0), p(s, r1, h1), p(s, r0, h1)], paint, light * .86);
}
/** A plate on a wall that faces the arena. */
const plate = ({ m, p, light }: Box, s0: number, s1: number, r: number, h0: number, h1: number, paint: Material, shade = 1): void => { m.face([p(s0, r, h0), p(s1, r, h0), p(s1, r, h1), p(s0, r, h1)], paint, light * shade); };
/** What is let into a wall: its sides, its heights and its paint. */
type Slab = readonly [s0: number, s1: number, h0: number, h1: number, paint: Material];
/** A slab in a frame of coloured marble. */
const panel = (s0: number, s1: number, h0: number, h1: number, frame: Material, slab: Material, wide = .12): readonly Slab[] => [[s0, s1, h0, h1, frame], [s0 + wide, s1 - wide, h0 + wide, h1 - wide, slab]];
/** A wall that faces the arena with slabs let into it, a later one over an earlier one: one plane, where nothing lies on anything. */
function inlaid(box: Box, r: number, wall: Slab, slabs: readonly Slab[]): void {
  const all = [wall, ...slabs], cuts = (a: 0 | 2): number[] => [...new Set(all.flatMap((slab) => [slab[a], slab[a + 1 as 1 | 3]]))].sort((x, y) => x - y), across = cuts(0), up = cuts(2);
  for (let j = 0; j + 1 < up.length; j++) {
    const h = (up[j]! + up[j + 1]!) / 2, row = across.slice(1).map((s, i) => { const mid = (s + across[i]!) / 2; return all.findLast(([s0, s1, h0, h1]) => mid > s0 && mid < s1 && h > h0 && h < h1)![4]; });
    for (let i = 0, from = 0; i < row.length; i++) if (row[i + 1] !== row[i]) { plate(box, across[from]!, across[i + 1]!, r, up[j]!, up[j + 1]!, row[i]!); from = i + 1; }
  }
}

// The wall below the platform, with its panels and grated openings, and the parapet on it.
function drawBase(box: Box): void {
  const { half, deep } = BOX, frame = box.own ? PORPHYRY : YELLOW, face = -FACE;
  block(box, -half, half, face, deep, SAND, FLOOR, MARBLE, true);
  // The plinth stops at the door, which is let into the wall.
  for (const [s0, s1] of [[-half - .06, -DOOR.frame], [DOOR.frame, half + .06]] as const) block(box, s0, s1, face - CLEAR, .1, SAND, SAND + .45, SHADE);
  block(box, -half - .08, half + .08, face - .14, .1, FLOOR - .3, FLOOR, MARBLE);
  const slabs: Slab[] = [[-DOOR.frame, DOOR.frame, SAND, SAND + DOOR.high + .3, SHADE], [-DOOR.half, DOOR.half, SAND, SAND + DOOR.high, OAK]];
  for (const side of [-1, 1]) {
    const from = side * 1.15, to = side * 2.95, [s0, s1] = [Math.min(from, to), Math.max(from, to)];
    slabs.push(...panel(s0 - .15, s1 + .15, SAND + .75, SAND + 2.15, SHADE, DARK, .15));
    for (let k = 1; k < 9; k++) { const s = s0 + (s1 - s0) * k / 9; plate(box, s - .025, s + .025, face - .03, SAND + .9, SAND + 2, GRATE); }
    for (const h of [1.25, 1.65]) plate(box, s0, s1, face - .04, SAND + h, SAND + h + .05, GRATE);
    const [a, b] = side < 0 ? [-half + .15, -3.25] : [3.25, half - .15];
    slabs.push(...panel(a, b, SAND + .75, SAND + 2.15, frame, MARBLE));
  }
  for (let k = 0; k < 5; k++) { const w = (2 * half - .3) / 5, s = -half + .15 + k * w; slabs.push(...panel(s + .05, s + w - .05, SAND + 2.6, FLOOR - .45, k % 2 ? GREEN : frame, MARBLE)); }
  inlaid(box, face, [-half, half, SAND, FLOOR, MARBLE], slabs);
  // The parapet, low enough to look over from a seat.
  block(box, -half, half, -FACE, .2 - FACE, FLOOR, FLOOR + .72, MARBLE, true);
  block(box, -half - .03, half + .03, -FACE - .05, .25 - FACE, FLOOR + .72, FLOOR + .84, MARBLE);
  inlaid(box, -FACE, [-half, half, FLOOR, FLOOR + .72, MARBLE], Array.from({ length: 7 }, (_, k) => { const w = (2 * half - .2) / 7, s = -half + .1 + k * w; return panel(s + .06, s + w - .06, FLOOR + .1, FLOOR + .64, box.own ? GILT : YELLOW, k % 2 ? MARBLE : frame); }).flat());
  for (const side of [-1, 1]) block(box, Math.min(side * half, side * (half - .2)), Math.max(side * half, side * (half - .2)), .2 - FACE, deep, FLOOR, FLOOR + .8, MARBLE, true);
}

/** One drum of a column of the porch, from one radius and height to the next. */
function tube({ m, p, light }: Box, s: number, r0: number, h0: number, r1: number, h1: number, paint: Material): void {
  const q = (k: number, r: number, h: number): Point3 => p(s + Math.cos(k * Math.PI / 5) * r, .3 + Math.sin(k * Math.PI / 5) * r, h);
  for (let k = 0; k < 10; k++) m.face([q(k, r0, h0), q(k + 1, r0, h0), q(k + 1, r1, h1), q(k, r1, h1)], paint, light * (.86 + .16 * -Math.sin((k + .5) * Math.PI / 5)));
}
/** The capitals of the porch in plain faces: what carved ones stand in for (boxCapitals). */
export function drawBoxCapitals(m: CitySolids, site: ColosseumSite): void {
  for (const own of [true, false]) for (const s of [-COLUMN, COLUMN]) tube(boxOf(m, site, own), s, .17, HEAD - .5, .26, HEAD - .06, SHADE);
}

// Two posts and two columns in front, a wall with panels and a door with a curtain behind, and the beam on them.
function drawPorch(box: Box): void {
  const { own } = box, { half, deep } = BOX, shaft = DRESS[own ? "emperor" : "giver"][2], frame = own ? PORPHYRY : YELLOW;
  for (const s of [-POST, POST]) for (const r of [.3, deep - .25]) {
    block(box, s - .27, s + .27, r - .27, r + .27, FLOOR, HEAD - .4, MARBLE, true);
    inlaid(box, r - .27, [s - .27, s + .27, FLOOR, HEAD - .4, MARBLE], [[s - .16, s + .16, FLOOR + 1, HEAD - .65, frame]]);
    block(box, s - .34, s + .34, r - .34, r + .34, HEAD - .4, HEAD - .22, SHADE);
    block(box, s - .3, s + .3, r - .3, r + .3, HEAD - .22, HEAD, MARBLE);
  }
  for (const s of [-COLUMN, COLUMN]) {
    block(box, s - .28, s + .28, .02, .58, FLOOR, FLOOR + .2, MARBLE);
    tube(box, s, .27, FLOOR + .2, .21, FLOOR + .38, MARBLE);
    tube(box, s, .2, FLOOR + .38, .165, HEAD - .5, shaft);
    block(box, s - .28, s + .28, .02, .58, HEAD - CLEAR, HEAD, MARBLE);
  }
  block(box, -POST, POST, deep - .26, deep - .1, FLOOR, HEAD, SHADE, true);
  inlaid(box, deep - .26, [-POST, POST, FLOOR, HEAD, SHADE], [...([[-4.6, -3.1], [-2.9, -1.1], [1.1, 2.9], [3.1, 4.6]] as const).flatMap(([s0, s1]) => [...panel(s0, s1, FLOOR + 1.1, HEAD - .3, frame, YELLOW), ...panel(s0, s1, FLOOR + .15, FLOOR + 1, GREEN, MARBLE)]), [-.85, .85, FLOOR, FLOOR + 2.7, MARBLE]]);
  drape(box, -.65, .65, deep - .44, FLOOR + 2.5, FLOOR + .04, 0);
  // The beam in two steps with a row of teeth under its cornice.
  for (const [r0, r1] of [[0, .6], [deep - .55, deep]] as const) block(box, -half, half, r0, r1, HEAD, HEAD + .45, MARBLE, !r0);
  for (const side of [-1, 1]) block(box, Math.min(side * half, side * (half - .55)), Math.max(side * half, side * (half - .55)), .6, deep - .55, HEAD, HEAD + .45, MARBLE);
  inlaid(box, 0, [-half, half, HEAD, HEAD + .45, MARBLE], [[-half + .1, half - .1, HEAD + .2, HEAD + .4, own ? GILT : frame]]);
  for (let k = 0; k < 30; k++) { const s = -half + .1 + (2 * half - .2) * (k + .25) / 30; block(box, s, s + .16, -.1, 0, HEAD + .45, HEAD + .57, MARBLE); }
  block(box, -half - .15, half + .15, -.18, deep + .1, HEAD + .57, EAVE, MARBLE);
}

// A gable to the arena with a wreath between tendrils, and a roof of marble tiles behind it.
function drawRoof({ m, p, light, own }: Box): void {
  const half = BOX.half + .15, back = BOX.deep + .1, at = (s: number): number => RIDGE - (RIDGE - EAVE) * Math.abs(s) / half, gold = own ? GILT : MARBLE;
  const leaf = (s: number, h: number, a: number, long: number, wide: number, r = .02): void => {
    const c = Math.cos(a), n = Math.sin(a), at = (along: number, side: number, out: number): Point3 => p(s + c * long * along - n * wide * side, r - out, h + n * long * along + c * wide * side);
    m.face([at(0, 0, 0), at(.55, 1, 0), at(1, 0, 0), at(.5, 0, .06)], gold, light * 1.04); m.face([at(0, 0, 0), at(.5, 0, .06), at(1, 0, 0), at(.55, -1, 0)], gold, light * .86);
  };
  /** A palm leaf on a corner of the gable. */
  const fan = (s: number, h: number, size: number): void => { for (let k = -3; k <= 3; k++) leaf(s, h, Math.PI / 2 + k * .4, size * (1 - Math.abs(k) * .1), size * .1, -.1); };
  for (const r of [.05, back]) m.face([p(-half, r, EAVE), p(half, r, EAVE), p(0, r, RIDGE)], SHADE, light * .96);
  for (const side of [-1, 1]) {
    // The sloping cornice, its underside, and the tiles with their ribs.
    m.face([p(0, -.18, RIDGE), p(side * half, -.18, EAVE), p(side * half, -.18, EAVE + .2), p(0, -.18, RIDGE + .22)], MARBLE, light);
    m.face([p(0, -.18, RIDGE), p(side * half, -.18, EAVE), p(side * half, .05, EAVE), p(0, .05, RIDGE)], SHADE, .6);
    for (let k = 0; k < 10; k++) {
      const [s0, s1, s2] = [k / 10, k / 10 + .1 / half, (k + 1) / 10].map((t) => side * half * t) as [number, number, number], h = (s: number, over = 0): number => at(s) + .22 - .02 * Math.abs(s) / half + over;
      m.face([p(s1, -.18, h(s1)), p(s2, -.18, h(s2)), p(s2, back, h(s2)), p(s1, back, h(s1))], MARBLE, .95);
      m.face([p(s0, -.18, h(s0, CLEAR)), p(s1, -.18, h(s1, CLEAR)), p(s1, back, h(s1, CLEAR)), p(s0, back, h(s0, CLEAR))], SHADE, .9);
      for (const s of [s0, s1]) m.face([p(s, -.18, h(s)), p(s, back, h(s)), p(s, back, h(s, CLEAR)), p(s, -.18, h(s, CLEAR))], SHADE, .7);
    }
    fan(side * (half - .12), EAVE + .16, .5);
  }
  fan(0, RIDGE + .16, .75);
  for (let k = 0; k < 14; k++) { const a = k * Math.PI / 7; leaf(Math.cos(a) * .32, EAVE + .52 + Math.sin(a) * .32, a + 1.9, .24, .05); }
  for (const side of [-1, 1]) for (let k = 0; k < 7; k++) {
    const s = side * (.75 + k * .5), h = EAVE + .3 + .08 * Math.sin(k * 2.1), size = .4 - k * .025;
    for (const turn of [.7, -.35]) leaf(s, h, side > 0 ? turn : Math.PI - turn, size, .07);
  }
}

/** One hanging cloth in deep folds from `top` to `foot`, drawn aside by `tie` of its width at a height where a cord holds it. */
function drape({ m, p, light, own }: Box, s0: number, s1: number, r: number, top: number, foot: number, tie: number): void {
  const [cloth, border] = DRESS[own ? "emperor" : "giver"], FOLDS = 5, N = FOLDS * 4, rows = tie ? [0, .25, .5, .62, .68, .84, .96, 1] : [0, .5, .94, 1];
  // `s0` is the side the cloth is drawn to.
  const width = (t: number): number => 1 - tie * Math.exp(-(((t - .65) / (t < .65 ? .34 : .5)) ** 2));
  const q = (k: number, t: number): Point3 => { const x = k / N, w = width(t); return p(s0 + (s1 - s0) * x * w, r + .07 * Math.sin(x * FOLDS * 2 * Math.PI) * (.6 + .4 * t), top + (foot - top) * t); };
  const lit = (k: number): number => light * (.8 + .24 * Math.sin(k / N * FOLDS * 2 * Math.PI - .9));
  for (let j = 0; j + 1 < rows.length; j++) for (let k = 0; k < N; k++) {
    const band = j + 2 === rows.length || (tie > 0 && j === 3);
    m.face([q(k, rows[j]!), q(k + 1, rows[j]!), q(k + 1, rows[j + 1]!), q(k, rows[j + 1]!)], band ? border : cloth, 1, [lit(k), lit(k + 1), lit(k + 1), lit(k)]);
  }
}

// In every bay of the porch two curtains, tied to its posts, and a cloth in hanging folds along the beam.
function drawCurtains(box: Box, from: number, to: number): void {
  const { m, p, light, own } = box, [cloth, border] = DRESS[own ? "emperor" : "giver"], a = from + .24, b = to - .24, reach = (b - a) * .42;
  drape(box, a, a + reach, .3, HEAD, FLOOR + .06, .72); drape(box, b, b - reach, .3, HEAD, FLOOR + .06, .72);
  const swags = Math.max(1, Math.round((b - a) / 1.2)), wide = (b - a) / swags, N = 8;
  for (let i = 0; i < swags; i++) for (let k = 0; k < N; k++) for (let j = 0; j < 4; j++) {
    const q = (n: number, row: number): Point3 => { const x = n / N, hang = .16 + .34 * Math.sin(x * Math.PI); return p(a + (i + x) * wide, .1 - .07 * Math.sin(row * 2.2) * Math.sin(x * Math.PI), HEAD - hang * row / 4); };
    const shade = [.98, .8, .97, .92][j]!;
    m.face([q(k, j), q(k + 1, j), q(k + 1, j + 1), q(k, j + 1)], j === 3 ? border : cloth, light * shade);
  }
}

// The high seat with its step, arms and carved back, and folding chairs of ivory beside it.
function drawSeats(box: Box): void {
  const { own } = box, seat = BOX.seat, cloth = DRESS[own ? "emperor" : "giver"][0];
  for (const s of boxSeats(own)) {
    if (s) {
      block(box, s - .3, s + .3, seat - .24, seat + .24, FLOOR + .5 - CLEAR, FLOOR + .5, cloth);
      // Two crossed pairs of curved legs.
      for (const r of [seat - .2, seat + .16]) for (const way of [-1, 1]) for (let k = 0; k < 4; k++) {
        const at = (t: number): number => s + way * .26 * Math.cos(t * Math.PI), h = (t: number): number => FLOOR + .43 * t;
        box.m.face([box.p(at(k / 4) - .03, r, h(k / 4)), box.p(at(k / 4) + .03, r, h(k / 4)), box.p(at((k + 1) / 4) + .03, r, h((k + 1) / 4)), box.p(at((k + 1) / 4) - .03, r, h((k + 1) / 4))], IVORY, box.light);
      }
      continue;
    }
    const gold = own ? GILT : MARBLE, foot = FLOOR + .3;
    block(box, -.85, .85, seat - 1, seat + .7, FLOOR, foot, own ? PORPHYRY : MARBLE);
    block(box, -.4, .4, seat - .3, seat + .36, foot, foot + .5 - CLEAR, gold);
    block(box, -.36, .36, seat - .28, seat + .3, foot + .5 - CLEAR, foot + .5, cloth);
    block(box, -.42, .42, seat + .3, seat + .42, foot, foot + 1.45, gold);
    plate(box, -.32, .32, seat + .3 - CLEAR, foot + .55, foot + 1.32, cloth);
    for (const side of [-1, 1]) {
      block(box, side * .42 - .05, side * .42 + .05, seat - .3, seat + .4, foot, foot + .72, gold);
      block(box, side * .42 - .06, side * .42 + .06, seat + .28, seat + .44, foot + 1.45, foot + 1.62, gold);
    }
  }
}
