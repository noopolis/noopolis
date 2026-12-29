// The carved marble inside the Colosseum, for an eye near enough to see it: Corinthian capitals of the top colonnade, a few
// with a head on them, and the balustrades at the doors between the rows, whose ends are griffins, winged sphinxes or horns
// of plenty. Pieces of all of these were dug up in the building; which stood at which door is not known.
import { ancientPaint, type CitySolids, type Material } from "../../../shared/layout/index.ts";
import { drawBoxCapitals } from "./colosseum-box.ts";
import { drawCarving } from "./colosseum-carvings.ts";
import { CAPITAL } from "./colosseum-cavea.ts";
import { facing } from "./city-landmark-kit.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { BAYS, COLONNADE, CUT_HALF, cuttingEnd, depthOf, RANKS, rowAt, SEAT_DOORS, type ColosseumSite, type SeatDoor } from "./colosseum-plan.ts";
import { across } from "./colosseum-place.ts";
import { drawArenaNets } from "./colosseum-podium.ts";
import type { Point3 } from "./street-path-types.ts";

const CARVED = ancientPaint("whiteMarble", "#e8e2d6"), DEEP = ancientPaint("whiteMarble", "#c9c1b2");
/** The doors that have balustrades: those at the end of a cutting, where people could fall. */
export const BALUSTRADES: readonly SeatDoor[] = SEAT_DOORS.filter((door) => door.kind === "slope");
export const TERMINALS = ["griffin", "sphinx", "horn"] as const;

/** The slabs of the balustrades, for all eyes that see the marble. */
export function drawColosseumMarble(m: CitySolids, site: ColosseumSite): void {
  for (const door of BALUSTRADES) drawBalustrade(m, site, door);
}
/** Capitals and beasts in plain blocks, for an eye too far to tell. */
export function drawColosseumBlocks(m: CitySolids, site: ColosseumSite): void {
  for (let bay = 0; bay < BAYS; bay++) drawLeaves(m, site, bay);
  eachTerminal(site, (name, p, middle, r, h, light) => { drawTerminal(m, p, name, middle, r, h, light); });
}
/** Capitals and beasts as they were carved, and the nets of the arena, for a near eye. */
export function drawColosseumCarved(m: CitySolids, site: ColosseumSite): void {
  for (let bay = 0; bay < BAYS; bay++) {
    const [nx, nz] = site.outward(bay);
    drawCarving(m, "capital", site.at(bay, depthOf(COLONNADE.columns), COLONNADE.capital - CAPITAL), [-nx, -nz], 1, CARVED);
    if (bay % 8 === 4) drawHead(m, site, bay);
  }
  eachTerminal(site, (name, p, middle, r, h, _light, [nx, nz]) => { drawCarving(m, name, p(middle, r - .1, h - .1), [-nx, -nz], .95, CARVED); });
  drawBoxCapitals(m, site);
  drawArenaNets(m, site);
}

// Two rows of eight leaves that curl over, and a scroll under each corner of the plate.
function drawLeaves(m: CitySolids, site: ColosseumSite, bay: number): void {
  const [x, , z] = site.at(bay, depthOf(COLONNADE.columns), 0), [nx, nz] = site.outward(bay), yaw = Math.atan2(nz, nx), foot = COLONNADE.capital - CAPITAL, u = CITY_UNIT;
  const p = (t: number, r: number, h: number): Point3 => [x + r * Math.cos(t) / u, site.y0 + (foot + h) / u, z + r * Math.sin(t) / u];
  for (const [turn, low, bend, tip, r] of [[0, .02, .44, .36, .45], [.5, .36, .84, .74, .5]] as const) for (let j = 0; j < 8; j++) {
    const t = yaw + (j + turn) * Math.PI / 4, light = facing([Math.cos(t), Math.sin(t)]);
    m.face([p(t - .3, r, low), p(t + .3, r, low), p(t + .24, r + .13, bend), p(t - .24, r + .13, bend)], CARVED, light, [.7, .7, 1.05, 1.05]);
    m.face([p(t - .24, r + .13, bend), p(t + .24, r + .13, bend), p(t + .07, r + .27, tip), p(t - .07, r + .27, tip)], CARVED, .9);
  }
  for (let j = 0; j < 4; j++) {
    const t = yaw + (j + .5) * Math.PI / 2, [cx, cy, cz] = p(t, .72, .92);
    m.box(cx, cy, cz, .16 / u, .26 / u, .24 / u, CARVED, t);
  }
  if (bay % 8 === 4) drawHead(m, site, bay);
}
// Every eighth capital has a head towards the arena.
function drawHead(m: CitySolids, site: ColosseumSite, bay: number): void {
  const foot = COLONNADE.capital - CAPITAL + 1.04, column = COLONNADE.columns, p = (side: number, out: number, h: number): Point3 => across(site, bay, side, column - out, foot + h);
  for (let k = 0; k < 8; k++) for (const [r0, o0, r1, o1] of [[.29, .6, .24, .76], [.24, .76, .11, .86], [.11, .86, 0, .88]] as const) {
    const q = (j: number, r: number, out: number): Point3 => p(Math.cos(j * Math.PI / 4) * r, out, Math.sin(j * Math.PI / 4) * r * 1.15);
    m.face(r1 ? [q(k, r0, o0), q(k + 1, r0, o0), q(k + 1, r1, o1), q(k, r1, o1)] : [q(k, r0, o0), q(k + 1, r0, o0), p(0, o1, 0)], CARVED, .86 + .12 * Math.sin((k + .5) * Math.PI / 4));
  }
}

/** Draws on the cutting of a door: `side` metres along the row, `r` the radius, `h` the height. */
type Place = (side: number, r: number, h: number) => Point3;

const HIGH = .82, THICK = .16, OUTER = CUT_HALF + .06;
/** The seats beside a door: how high they lie at a radius. */
function slopeAt(door: SeatDoor): { readonly rise: number; readonly seat: (r: number) => number } {
  const rank = RANKS.find(({ radius: [from, to] }) => door.radius >= from - .01 && door.radius < to - .01)!, rise = (rank.height[1] - rank.height[0]) / (rank.radius[1] - rank.radius[0]);
  return { rise, seat: (r) => rowAt(rank, 0).height + (r - rank.radius[0]) * rise };
}

type Terminal = (typeof TERMINALS)[number];
/** The two ends towards the arena of every balustrade, and what stands on them. */
function eachTerminal(site: ColosseumSite, draw: (name: Terminal, p: Place, middle: number, r: number, h: number, light: number, outward: readonly [number, number]) => void): void {
  BALUSTRADES.forEach((door, i) => {
    const out = site.outward(door.bay, depthOf(door.radius)), start = door.radius + .35, p: Place = (side, r, h) => across(site, door.bay, side, r, h);
    for (const side of [-1, 1]) draw(TERMINALS[i % TERMINALS.length]!, p, side * (OUTER + THICK / 2), start, slopeAt(door).seat(start), facing([-out[0], -out[1]]), out);
  });
}

function drawBalustrade(m: CitySolids, site: ColosseumSite, door: SeatDoor): void {
  const { rise, seat } = slopeAt(door), r0 = door.radius, r1 = cuttingEnd(door), p: Place = (side, r, h) => across(site, door.bay, side, r, h);
  const [nx, nz] = site.outward(door.bay, depthOf(r0)), light = facing([-nx, -nz]), beside = facing([-nz, nx]);
  for (const side of [-1, 1]) {
    const a = side * OUTER, b = side * (OUTER + THICK), start = r0 + .35;
    for (const s of [a, b]) m.face([p(s, start, seat(start) - .25), p(s, r1, seat(r1) - .25), p(s, r1, seat(r1) + HIGH), p(s, start, seat(start) + HIGH)], CARVED, s === a ? beside * .9 : beside, [.8, .8, 1, 1]);
    m.face([p(a, start, seat(start) + HIGH), p(b, start, seat(start) + HIGH), p(b, r1, seat(r1) + HIGH), p(a, r1, seat(r1) + HIGH)], CARVED, 1);
    for (const t of [.28, .72]) { const r = start + (r1 - start) * t; flower(m, (x, y, out) => p(b + side * out, r + x, seat(r) + .4 + x * rise + y), .24, beside); }
  }
  // The slab over the door, towards the arena, with tendrils.
  const top = seat(r1) + HIGH, foot = seat(r1) - .1;
  for (const r of [r1, r1 + THICK]) m.face([p(-OUTER, r, foot), p(OUTER, r, foot), p(OUTER, r, top), p(-OUTER, r, top)], CARVED, light, [.85, .85, 1, 1]);
  m.face([p(-OUTER, r1, top), p(OUTER, r1, top), p(OUTER, r1 + THICK, top), p(-OUTER, r1 + THICK, top)], CARVED, 1);
  for (const s of [-.55, 0, .55]) flower(m, (x, y, out) => p(s + x, r1 - out, (foot + top) / 2 + y), .23, light);
}

/** A flower in a round tendril, raised from the slab. */
function flower(m: CitySolids, at: (x: number, y: number, out: number) => Point3, r: number, light: number): void {
  const p = (k: number, size: number, out: number): Point3 => at(Math.cos(k * Math.PI / 3) * size, Math.sin(k * Math.PI / 3) * size, out);
  for (let k = 0; k < 6; k++) {
    const up = .9 + .14 * Math.sin((k + .5) * Math.PI / 3);
    m.face([p(k, r, .01), p(k + 1, r, .01), p(k + 1, r * .72, .06), p(k, r * .72, .06)], CARVED, light * up);
    m.face([p(k, r * .42, .02), p(k + 1, r * .42, .02), at(0, 0, .08)], k % 2 ? CARVED : DEEP, light * up);
  }
}

/** Outlines of the animals and the horn, seen from the side: metres towards the arena, and up. */
const BODY = [[-.1, 0], [.34, 0], [.42, .34], [.1, .62], [-.1, .5]], NECK = [[.12, .55], [.42, .3], [.5, .74], [.24, .86]], WING = [[-.16, .36], [.2, .5], [.08, .9], [-.3, 1.16]], PAW = [[.3, 0], [.66, 0], [.62, .13], [.32, .16]];
const SHAPES: Readonly<Record<Terminal, readonly (readonly (readonly number[])[])[]>> = {
  griffin: [BODY, NECK, WING, PAW, [[.22, .8], [.5, .72], [.74, .82], [.56, 1.02], [.28, 1.06]], [[.3, 1.04], [.42, 1.02], [.3, 1.22]]],
  sphinx: [BODY, NECK, WING, PAW, [[.24, .8], [.52, .76], [.58, 1.02], [.42, 1.18], [.22, 1.1]]],
  horn: [[[-.1, 0], [.16, 0], [.3, .24], [.02, .3]], [[.02, .3], [.3, .24], [.36, .62], [0, .66]], [[0, .66], [.36, .62], [.6, .98], [.02, 1.06]], [[.06, 1.04], [.56, .97], [.46, 1.2], [.18, 1.24]]],
};
function drawTerminal(m: CitySolids, p: Place, name: Terminal, middle: number, r: number, h: number, light: number): void {
  for (const [k, shape] of SHAPES[name].entries()) {
    const half = k === 0 || name === "horn" ? .13 : .1, at = (side: number, [x = 0, y = 0]: readonly number[]): Point3 => p(middle + side * half, r - x, h - .1 + y), paint: Material = CARVED;
    for (const side of [-1, 1]) m.face(shape.map((q) => at(side, q)), paint, light * .92);
    shape.forEach((a, i) => { const b = shape[(i + 1) % shape.length]!; m.face([at(-1, a), at(1, a), at(1, b), at(-1, b)], paint, light); });
  }
}
