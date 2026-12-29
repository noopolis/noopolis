// The inside of the Colosseum: the sand with its trapdoors, the podium with the two boxes, four ranks of seats with their
// walkways, walls, doors and stairs, and the colonnade under its roof at the top. All sizes come from colosseum-plan.ts.
import { ancientPaint, type CitySolids, type Material } from "../../../shared/layout/index.ts";
import { facing } from "./city-landmark-kit.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { fourfold, NICHES, RAMPS } from "./colosseum-below.ts";
import {
  AISLES, ARENA_DOORS, axes, BAYS, COLONNADE, CUT_HALF, CUT_ROWS, cuttingAt, cuttingEnd, depthOf, GATE, HIGH_WALL, PODIUM, RANKS, rowAt, SAND, SEAT_DOORS, TOP, WALKWAY,
  type ColosseumSite, type Rank, type SeatDoor,
} from "./colosseum-plan.ts";
import type { Point3 } from "./street-path-types.ts";

const MARBLE = ancientPaint("whiteMarble", "#e0d9cc"), MARBLE_SHADE = ancientPaint("whiteMarble", "#cbc3b5"), STONE = ancientPaint("limestone", "#cfc4b4");
const STONE_SHADE = ancientPaint("limestone", "#b7ac9c"), WOOD = ancientPaint("timber", "#8d6a48"), WOOD_SHADE = ancientPaint("timber", "#6d4f35");
const PAINTED = ancientPaint("plaster", "#a3503c"), CREAM = ancientPaint("plaster", "#ddd0b8"), OCHRE = ancientPaint("plaster", "#c69a55"), ROOF = ancientPaint("terracotta", "#b88c6c");
const GRANITE = ancientPaint("plaster", "#9d9389"), PURPLE = "#6b2f58", GOLD = ancientPaint("plaster", "#c79a40"), DARK = "#2b241d";
/** The seats of each rank: white marble on all the stone rows, and planks under the colonnade. */
const SEATS: Readonly<Record<Rank["id"], readonly [Material, Material]>> = {
  podium: [MARBLE, MARBLE_SHADE], first: [MARBLE, MARBLE_SHADE], second: [MARBLE, MARBLE_SHADE], third: [MARBLE, MARBLE_SHADE], wood: [WOOD, WOOD_SHADE],
};
const SAND_PAINT = "#d8bf90", BOARD = ancientPaint("timber", "#a98a5c");

export function drawColosseumCavea(m: CitySolids, site: ColosseumSite): void {
  drawArena(m, site);
  for (let i = 0; i < BAYS; i++) {
    const ring = ringOf(m, site, i);
    for (const rank of RANKS) drawRows(m, site, i, ring, rank);
    drawWalks(ring);
    drawWindow(m, site, i);
    drawColonnade(m, site, i, ring);
  }
  for (const rank of RANKS) for (const bay of AISLES[rank.id]) drawAisle(m, site, rank, bay);
  for (const door of SEAT_DOORS) drawDoor(m, site, door);
  drawBox(m, site, GATE.emperor);
  drawBox(m, site, GATE.giver);
}

/** A strip of one bay between two rings, given by radius on the short axis and height; `light` as it faces. */
type Ring = (r0: number, h0: number, r1: number, h1: number, paint: Material, light?: number, shade?: readonly number[]) => void;
function ringOf(m: CitySolids, site: ColosseumSite, i: number): Ring {
  const [nx, nz] = site.outward(i), inward = facing([-nx, -nz]);
  return (r0, h0, r1, h1, paint, light = r0 === r1 ? inward : 1, shade) => {
    const d0 = depthOf(r0), d1 = depthOf(r1);
    m.face([site.at(i - .5, d0, h0), site.at(i + .5, d0, h0), site.at(i + .5, d1, h1), site.at(i - .5, d1, h1)], paint, light, shade);
  };
}

function drawRows(m: CitySolids, site: ColosseumSite, i: number, ring: Ring, rank: Rank): void {
  const [seat, front] = SEATS[rank.id], high = (rank.height[1] - rank.height[0]) / rank.rows, cut = cuttingAt(rank, i);
  for (let row = 0; row < rank.rows; row++) {
    const { radius, height, depth } = rowAt(rank, row);
    if (cut && row >= cut.row && row < cut.row + CUT_ROWS) { drawCutRow(m, site, i, rank, row, cut.floor); continue; }
    ring(radius, height - high, radius, height, front, undefined, [.74, .74, 1, 1]);
    // Feet of the row above rub the back of a seat dark.
    ring(radius, height, radius + depth, height, seat, .97, [1.03, 1.03, .84, .84]);
  }
}

// One row beside a cutting: the seat stops on both sides, and its end is the wall of the cutting.
function drawCutRow(m: CitySolids, site: ColosseumSite, i: number, rank: Rank, row: number, floor: number): void {
  const [seat, front] = SEATS[rank.id], { radius: r0, height, depth } = rowAt(rank, row), r1 = r0 + depth, high = (rank.height[1] - rank.height[0]) / rank.rows;
  const light = facing([-site.outward(i)[0], -site.outward(i)[1]]);
  for (const side of [-1, 1]) {
    const inner = (r: number, h: number): Point3 => across(site, i, side * CUT_HALF, r, h), edge = (r: number, h: number): Point3 => site.at(i + side * .5, depthOf(r), h);
    m.face([edge(r0, height - high), inner(r0, height - high), inner(r0, height), edge(r0, height)], front, light, [.74, .74, 1, 1]);
    m.face([edge(r0, height), inner(r0, height), inner(r1, height), edge(r1, height)], seat, .97, [1.03, 1.03, .84, .84]);
    m.face([inner(r0, floor), inner(r1, floor), inner(r1, height), inner(r0, height)], STONE, .84, [.72, .72, 1, 1]);
  }
  m.face([across(site, i, -CUT_HALF, r0, floor), across(site, i, CUT_HALF, r0, floor), across(site, i, CUT_HALF, r1, floor), across(site, i, -CUT_HALF, r1, floor)], STONE_SHADE, .92);
}

function drawWalks(ring: Ring): void {
  const first = RANKS[1]!, second = RANKS[2]!, third = RANKS[3]!;
  // The wall round the arena: smooth and painted, between a foot and a coping of marble, for nothing shows that slabs of
  // marble covered it. Behind its parapet lies the platform of the senators.
  ring(PODIUM.front, SAND, PODIUM.front, SAND + .5, MARBLE, undefined, [.7, .7, .9, .9]);
  ring(PODIUM.front, SAND + .5, PODIUM.front, SAND + .75, OCHRE);
  ring(PODIUM.front, SAND + .75, PODIUM.front, PODIUM.parapet - .75, PAINTED, undefined, [.86, .86, 1, 1]);
  ring(PODIUM.front, PODIUM.parapet - .75, PODIUM.front, PODIUM.parapet - .5, OCHRE);
  ring(PODIUM.front, PODIUM.parapet - .5, PODIUM.front, PODIUM.parapet, MARBLE);
  ring(PODIUM.front, PODIUM.parapet, PODIUM.front + .35, PODIUM.parapet, MARBLE);
  ring(PODIUM.front + .35, PODIUM.floor, PODIUM.front + .35, PODIUM.parapet, MARBLE_SHADE, .7);
  ring(PODIUM.front + .35, PODIUM.floor, RANKS[0]!.radius[0], PODIUM.floor, GRANITE);
  // Two walkways with the walls behind them.
  ring(first.radius[1], WALKWAY.floor, WALKWAY.to, WALKWAY.floor, STONE_SHADE);
  ring(WALKWAY.to, WALKWAY.floor, WALKWAY.to, WALKWAY.top, MARBLE, undefined, [.76, .76, 1, 1]);
  ring(WALKWAY.to, WALKWAY.top, second.radius[0], WALKWAY.top, MARBLE);
  ring(second.radius[1], HIGH_WALL.from, HIGH_WALL.radius, HIGH_WALL.from, STONE_SHADE);
  ring(HIGH_WALL.radius, HIGH_WALL.from, HIGH_WALL.radius, HIGH_WALL.top - .7, MARBLE, undefined, [.74, .74, .96, .96]);
  ring(HIGH_WALL.radius - .35, HIGH_WALL.top - .7, HIGH_WALL.radius - .35, HIGH_WALL.top, MARBLE);
  ring(HIGH_WALL.radius, HIGH_WALL.top - .7, HIGH_WALL.radius - .35, HIGH_WALL.top - .7, MARBLE_SHADE, .6);
  ring(HIGH_WALL.radius - .35, HIGH_WALL.top, third.radius[0], HIGH_WALL.top, MARBLE);
  ring(third.radius[1], third.height[1], COLONNADE.wall, third.height[1], STONE_SHADE);
  ring(COLONNADE.wall, third.height[1], COLONNADE.wall, COLONNADE.floor, CREAM, undefined, [.76, .76, 1, 1]);
  ring(COLONNADE.wall, COLONNADE.floor, RANKS[4]!.radius[0], COLONNADE.floor, STONE);
}

// Windows light the passage behind the high wall, between its doors: one in a bay, in a frame of marble.
function drawWindow(m: CitySolids, site: ColosseumSite, bay: number): void {
  if (SEAT_DOORS.some((door) => door.radius === HIGH_WALL.radius && door.bay === bay)) return;
  const plate = (half: number, h0: number, h1: number, out: number, paint: Material, light: number): void => {
    const p = (side: number, h: number): Point3 => across(site, bay, side * half, HIGH_WALL.radius - out, h);
    m.face([p(-1, h0), p(1, h0), p(1, h1), p(-1, h1)], paint, light);
  };
  plate(.95, 27.3, 29.7, .04, MARBLE_SHADE, 1);
  plate(.62, 27.6, 29.35, .07, DARK, 1);
}

function drawColonnade(m: CitySolids, site: ColosseumSite, i: number, ring: Ring): void {
  const { columns, floor, capital, roof, back } = COLONNADE, eave = columns - 1.1;
  ring(RANKS[4]!.radius[1], RANKS[4]!.height[1], back, RANKS[4]!.height[1], WOOD);
  ring(back, 42.5, back, roof, CREAM, undefined, [.7, .7, .55, .55]);
  ring(columns - .5, capital, columns - .5, capital + .9, MARBLE);
  ring(columns - .5, capital, columns + .5, capital, MARBLE_SHADE, .55);
  ring(eave, capital + .9, eave, roof + .1, WOOD_SHADE);
  ring(columns - .5, capital + .9, eave, capital + .9, WOOD_SHADE, .55);
  ring(eave, roof + .1, back, TOP + .1, ROOF);
  ring(columns + .5, capital + .6, back, roof, WOOD_SHADE, .5);
  ring(back, TOP + .1, depthEdge, TOP + .1, STONE);
  // One column in every bay, of dark granite, with a marble base and capital.
  const [x, , z] = site.at(i, depthOf(columns), 0), y = (h: number): number => site.y0 + h / CITY_UNIT, u = CITY_UNIT, [nx, nz] = site.outward(i);
  const yaw = Math.atan2(nz, nx);
  m.box(x, y(floor), z, 1.15 / u, .4 / u, 1.15 / u, MARBLE, yaw);
  for (let j = 0; j < 8; j++) {
    const a = j * Math.PI / 4, b = a + Math.PI / 4, p = (t: number, r: number, h: number): Point3 => [x + r * Math.cos(t) / u, y(h), z + r * Math.sin(t) / u];
    m.face([p(a, .43, floor + .4), p(b, .43, floor + .4), p(b, .37, capital - CAPITAL), p(a, .37, capital - CAPITAL)], GRANITE, facing([Math.cos(a + Math.PI / 8), Math.sin(a + Math.PI / 8)]));
  }
  // The bell of the capital and the plate on it; its leaves are drawn for near eyes only (colosseum-marble.ts).
  for (let j = 0; j < 8; j++) {
    const a = j * Math.PI / 4, b = a + Math.PI / 4, p = (t: number, r: number, h: number): Point3 => [x + r * Math.cos(t) / u, y(h), z + r * Math.sin(t) / u];
    m.face([p(a, .42, capital - CAPITAL), p(b, .42, capital - CAPITAL), p(b, .62, capital - .2), p(a, .62, capital - .2)], MARBLE_SHADE, facing([Math.cos(a + Math.PI / 8), Math.sin(a + Math.PI / 8)]));
  }
  m.box(x, y(capital - .2), z, 1.25 / u, .2 / u, 1.25 / u, MARBLE, yaw);
}
/** The height of a capital: those found are 0.9 to 1.5 m high. */
export const CAPITAL = 1.35;
/** The inner edge of the outside wall's cornice, as a radius. */
const depthEdge = 77.8;

/** Steps half as high as a seat, in the rows of one bay. */
function drawAisle(m: CitySolids, site: ColosseumSite, rank: Rank, bay: number): void {
  const [paint, front] = SEATS[rank.id], half = .55, high = (rank.height[1] - rank.height[0]) / rank.rows;
  const cut = cuttingAt(rank, bay);
  for (let row = 0; row < rank.rows; row++) {
    if (cut && row >= cut.row && row < cut.row + CUT_ROWS) continue;
    const { radius, height, depth } = rowAt(rank, row), r0 = radius - depth * .5, h0 = height - high, h1 = height - high * .5;
    const p = (side: number, r: number, h: number): Point3 => across(site, bay, side * half, r, h);
    m.face([p(-1, r0, h0), p(1, r0, h0), p(1, r0, h1), p(-1, r0, h1)], front, .8);
    m.face([p(-1, r0, h1), p(1, r0, h1), p(1, radius, h1), p(-1, radius, h1)], paint, .9);
    m.face([p(-1, radius, height + .012), p(1, radius, height + .012), p(1, radius + depth * .5, height + .012), p(-1, radius + depth * .5, height + .012)], paint, .86);
  }
}

/** A place `side` metres along the ring from the middle of a bay. */
export function across(site: ColosseumSite, bay: number, side: number, radius: number, h: number): Point3 {
  const [x, y, z] = site.at(bay, depthOf(radius), h), [nx, nz] = site.outward(bay, depthOf(radius));
  return [x - nz * side / CITY_UNIT, y, z + nx * side / CITY_UNIT];
}

// A dark opening in its frame of marble: in a wall, or where a cutting ends under the rows.
function drawDoor(m: CitySolids, site: ColosseumSite, door: SeatDoor): void {
  const wall = door.kind === "wall", high = wall ? 2 : 2.05, half = wall ? .8 : CUT_HALF - .2, h = door.floor, r = wall ? door.radius : cuttingEnd(door);
  const plate = (s0: number, s1: number, h0: number, h1: number, out: number, paint: Material, light: number): void => {
    const p = (s: number, height: number): Point3 => across(site, door.bay, s, r - out, height);
    m.face([p(s0, h0), p(s1, h0), p(s1, h1), p(s0, h1)], paint, light);
  };
  plate(-half, half, h, h + high - .15, .08, DARK, 1);
  for (const side of [-1, 1]) plate(side * half, side * (half + (wall ? .26 : .2)), h, h + high, .12, MARBLE, .95);
  plate(-half - (wall ? .4 : .2), half + (wall ? .4 : .2), h + high - .15, h + high + .18, .16, MARBLE, 1);
}

// The sand over its boards, the trapdoors of the lifts in it, and the doors in the wall round it.
function drawArena(m: CitySolids, site: ColosseumSite): void {
  const rim = Array.from({ length: BAYS }, (_, i): Point3 => site.at(i, depthOf(PODIUM.front), SAND)), middle = site.put(0, 0, SAND);
  for (let i = 0; i < BAYS; i++) m.face([middle, rim[i]!, rim[(i + 1) % BAYS]!], SAND_PAINT, .98, [1, .93, .93]);
  const hatch = (u: number, v: number, w: number, d: number): void =>
    m.face([site.put(u - w, v - d, SAND + .02), site.put(u + w, v - d, SAND + .02), site.put(u + w, v + d, SAND + .02), site.put(u - w, v + d, SAND + .02)], BOARD, .93);
  for (const [u, v] of fourfold(NICHES)) hatch(u, v, .55, .55);
  for (const [u, v] of fourfold(RAMPS)) hatch(u, v, 1.55, 1);
  for (const bay of [...ARENA_DOORS, GATE.dead, GATE.parade]) {
    const gate = bay === GATE.dead || bay === GATE.parade, half = gate ? 1.5 : .55, high = gate ? 3.4 : 2, face = PODIUM.front - (bay % 20 === 0 && !gate ? .3 : .05);
    const p = (s: number, h: number, out = 0): Point3 => across(site, bay, s, face - out, SAND + h);
    m.face([p(-half - .25, 0), p(half + .25, 0), p(half + .25, high + .3), p(-half - .25, high + .3)], MARBLE_SHADE, 1);
    m.face([p(-half, 0, .04), p(half, 0, .04), p(half, high, .04), p(-half, high, .04)], gate ? DARK : WOOD_SHADE, .8);
  }
}

// A box on the short axis, on a platform before the first rank: the emperor's with a purple canopy on four columns, and
// opposite it the plainer one of the giver of the games.
function drawBox(m: CitySolids, site: ColosseumSite, bay: number): void {
  const own = bay === GATE.emperor, half = own ? 6.5 : 5, r0 = PODIUM.front, r1 = r0 + 7, h = 4.3, [nx, nz] = site.outward(bay);
  const p = (s: number, r: number, height: number): Point3 => {
    const [x, y, z] = site.at(bay, depthOf(r0), height), out = (r - r0) / CITY_UNIT, side = s / CITY_UNIT;
    return [x + nx * out - nz * side, y, z + nz * out + nx * side];
  };
  const light = facing([-nx, -nz]), yaw = Math.atan2(nz, nx), u = CITY_UNIT;
  const slab = (s0: number, s1: number, a: number, b: number, h0: number, h1: number, paint: Material): void => {
    m.face([p(s0, a, h1), p(s1, a, h1), p(s1, b, h1), p(s0, b, h1)], paint, 1);
    m.face([p(s0, a, h0), p(s1, a, h0), p(s1, a, h1), p(s0, a, h1)], paint, light);
    for (const s of [s0, s1]) m.face([p(s, a, h0), p(s, b, h0), p(s, b, h1), p(s, a, h1)], paint, light * .86);
  };
  slab(-half, half, r0 - .25, r1, SAND, h, own ? ancientPaint("plaster", "#8c4a44") : MARBLE);
  slab(-half, half, r0 - .3, r0 + .05, h, h + .85, MARBLE);
  for (const side of [-1, 1]) slab(side * half, side * (half - .3), r0, r1, h, h + .85, MARBLE);
  slab(-half, half, r1 - .2, r1, h, h + (own ? 3.4 : 1.2), own ? PAINTED : MARBLE);
  for (const [s, r] of [[-half + .6, r0 + .7], [half - .6, r0 + .7], [-half + .6, r1 - .8], [half - .6, r1 - .8]] as const) {
    const [x, y, z] = p(s, r, h);
    m.box(x, y, z, .7 / u, .3 / u, .7 / u, MARBLE, yaw);
    m.box(x, y + .3 / u, z, .42 / u, (own ? 4.4 : 3.6) / u, .42 / u, own ? GOLD : MARBLE, yaw);
    m.box(x, y + (own ? 4.7 : 3.9) / u, z, .75 / u, .4 / u, .75 / u, own ? GOLD : MARBLE, yaw);
  }
  // The cloth hangs a little between its poles and falls in a border at the front.
  const cloth = own ? PURPLE : "#d9c7a0", low = h + (own ? 5.1 : 4.3), top = h + (own ? 6.1 : 4.8), mid = (r0 + r1) / 2;
  m.face([p(-half, r0, low), p(half, r0, low), p(half, mid, top), p(-half, mid, top)], cloth, 1);
  m.face([p(-half, mid, top), p(half, mid, top), p(half, r1, low), p(-half, r1, low)], cloth, .86);
  for (const side of [-1, 1]) m.face([p(side * half, r0, low), p(side * half, r1, low), p(side * half, mid, top)], cloth, .8);
  m.face([p(-half, r0 - .03, low - .32), p(half, r0 - .03, low - .32), p(half, r0 - .03, low), p(-half, r0 - .03, low)], own ? GOLD : cloth, light);
  // The high seat and those beside it.
  for (const s of own ? [0, -2.4, 2.4, -4.2, 4.2] : [0, -1.9, 1.9]) {
    const first = s === 0, [x, y, z] = p(s, r0 + 3.6, h), w = first ? 1.1 : .75, paint = first && own ? GOLD : MARBLE;
    if (first) m.box(x, y, z, 2.2 / u, .3 / u, 2.2 / u, MARBLE, yaw);
    const base = first ? y + .3 / u : y, [bx, , bz] = p(s, r0 + 4.05, h);
    m.box(x, base, z, .8 / u, .5 / u, w / u, paint, yaw);
    m.box(bx, base, bz, .14 / u, (first ? 1.7 : 1.1) / u, w / u, paint, yaw);
  }
}

/** Is a place in metres on the sand? */
export const onSand = (u: number, v: number): boolean => { const { a, b } = axes(depthOf(PODIUM.front)); return (u / a) ** 2 + (v / b) ** 2 < 1; };
