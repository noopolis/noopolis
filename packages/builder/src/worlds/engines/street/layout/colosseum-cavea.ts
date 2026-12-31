// The inside of the Colosseum: the sand with its trapdoors, the podium with the two boxes, four ranks of seats with their
// walkways, walls and stairs, and the roof over the colonnade at the top. Columns, doors and floors come from colosseum-plain.ts
// for a far eye and from colosseum-stones.ts for a near one. All sizes come from colosseum-plan.ts.
import { ancientPaint, type CitySolids, type Material } from "../../../shared/layout/index.ts";
import { facing } from "./city-landmark-kit.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { fourfold, NICHES, RAMPS } from "./colosseum-below.ts";
import { drawBoxes } from "./colosseum-box.ts";
import { across, CLEAR, laid, ringOf, straightBefore, type Ring } from "./colosseum-place.ts";
import { drawArenaWall } from "./colosseum-podium.ts";
import {
  AISLES, ARENA_DOORS, axes, BAYS, COLONNADE, CUT_HALF, CUT_ROWS, cuttingAt, cuttingBay, depthOf, GATE, HIGH_WALL, PODIUM, RANKS, rowAt, SAND, SEAT_DOORS, TOP, WALKWAY,
  type ColosseumSite, type Rank, type SeatDoor,
} from "./colosseum-plan.ts";
import type { Point3 } from "./street-path-types.ts";

const MARBLE = ancientPaint("whiteMarble", "#e0d9cc"), MARBLE_SHADE = ancientPaint("whiteMarble", "#cbc3b5"), STONE = ancientPaint("limestone", "#cfc4b4"), WOOD = ancientPaint("timber", "#8d6a48"), WOOD_SHADE = ancientPaint("timber", "#6d4f35");
/** What people sit and walk on: rubbed smooth, for the slabs of the marble finish lie by the map and not along the rows. */
const WORN = ancientPaint("plaster", "#e0d9cc");
const CREAM = ancientPaint("plaster", "#ddd0b8"), ROOF = ancientPaint("terracotta", "#b88c6c");
const DARK = "#2b241d";
/** The seats of each rank: white marble on all the stone rows, and planks under the colonnade. */
const SEATS: Readonly<Record<Rank["id"], readonly [Material, Material]>> = {
  podium: [WORN, MARBLE_SHADE], first: [WORN, MARBLE_SHADE], second: [WORN, MARBLE_SHADE], third: [WORN, MARBLE_SHADE], wood: [WOOD, WOOD_SHADE],
};
/** The hole a door leaves in its wall: half its width, and its height. */
const GATE_HOLE = { half: .74, high: 1.88 } as const;
const SAND_PAINT = "#bca67d", BOARD = ancientPaint("timber", "#a98a5c");

export function drawColosseumCavea(m: CitySolids, site: ColosseumSite): void {
  drawArena(m, site);
  for (let i = 0; i < BAYS; i++) {
    const ring = ringOf(m, site, i);
    for (const rank of RANKS) drawRows(m, site, i, ring, rank);
    drawArenaWall(m, site, i);
    drawWalks(ring);
    DOOR_WALLS.forEach((wall, k) => { drawDoorWall(m, site, i, wall, k < 2 ? MARBLE : CREAM, k < 3 ? [.75, .75, 1, 1] : [.7, .7, .55, .55]); });
    drawColonnade(ring);
  }
  for (const rank of RANKS) for (const bay of AISLES[rank.id]) drawAisle(m, site, rank, bay);
  drawBoxes(m, site);
}

function drawRows(m: CitySolids, site: ColosseumSite, i: number, ring: Ring, rank: Rank): void {
  const [seat, front] = SEATS[rank.id], high = (rank.height[1] - rank.height[0]) / rank.rows, cuts = [i - 1, i, i + 1].flatMap((bay) => cuttingAt(rank, (bay + BAYS) % BAYS) ?? []);
  for (let row = 0; row < rank.rows; row++) {
    const { radius, height, depth } = rowAt(rank, row), cut = cuts.find((c) => row >= c.row && row < c.row + CUT_ROWS && reaches(c.door, i, radius + depth));
    if (cut) { drawCutRow(m, site, i, cut.door, rank, row); continue; }
    ring(radius, height - high, radius, height, front, undefined, [.74, .74, 1, 1]);
    // Feet of the row above rub the back of a seat dark.
    ring(radius, height, radius + depth, height, seat, .97, [1.03, 1.03, .84, .84]);
  }
}

/** The edge of a cutting at a radius, as a place in a bay: the cutting runs straight, so at its end it may lie in the next bay. */
function edgeIn(door: SeatDoor, bay: number, radius: number, side: number): number {
  return cuttingBay(door, radius, side * (CUT_HALF + .02)) + Math.round((bay - door.bay) / BAYS) * BAYS - bay;
}
/** The seats and their fronts in a bay, planks along the row. */
function seatsAt(site: ColosseumSite, bay: number, { id }: Rank): readonly [Material, Material] { const [nx, nz] = site.outward(bay), [seat, front] = SEATS[id]; return [laid(seat, -nz, nx), laid(front, -nz, nx)]; }
const reaches = (door: SeatDoor, bay: number, radius: number): boolean => edgeIn(door, bay, radius, -1) < .5 && edgeIn(door, bay, radius, 1) > -.5;

// One row beside a cutting: the seat stops on both sides, under the balustrade.
function drawCutRow(m: CitySolids, site: ColosseumSite, bay: number, door: SeatDoor, rank: Rank, row: number): void {
  const [seat, front] = seatsAt(site, bay, rank), { radius: r0, height, depth } = rowAt(rank, row), r1 = r0 + depth, high = (rank.height[1] - rank.height[0]) / rank.rows;
  const light = facing([-site.outward(bay)[0], -site.outward(bay)[1]]);
  for (const side of [-1, 1]) {
    // How much of the row is left at a radius, in bays; the edge of the bay may cross the edge of the cutting between two radii.
    const left = (r: number): number => .5 - side * edgeIn(door, bay, r, side), w0 = left(r0), w1 = left(r1);
    if (w0 <= 0 && w1 <= 0) continue;
    const from = w0 < 0 ? r0 + depth * w0 / (w0 - w1) : r0, to = w1 < 0 ? r0 + depth * w0 / (w0 - w1) : r1;
    // A row is straight within its bay, and so is what is left of it: on the arc it would part from the row before it.
    const edge = (r: number, h: number, end = side): Point3 => site.at(bay + end * .5, depthOf(r), h);
    const inner = (r: number, h: number): Point3 => { const t = Math.min(1, Math.max(0, left(r))), a = edge(r, h), b = edge(r, h, -side); return [a[0] + (b[0] - a[0]) * t, a[1], a[2] + (b[2] - a[2]) * t]; };
    if (w0 > 0) m.face([edge(r0, height - high), inner(r0, height - high), inner(r0, height), edge(r0, height)], front, light, [.74, .74, 1, 1]);
    m.face([edge(from, height), inner(from, height), inner(to, height), edge(to, height)], seat, .97, [1.03, 1.03, .84, .84]);
  }
}

/** The walls behind the walkways and the colonnade: radius, foot and top. The doors to the seats go through them. */
export const DOOR_WALLS = [[WALKWAY.to, WALKWAY.floor, WALKWAY.top], [HIGH_WALL.radius, HIGH_WALL.from, HIGH_WALL.top - .7], [COLONNADE.wall, RANKS[3]!.height[1], COLONNADE.floor], [COLONNADE.back, 42.5, COLONNADE.roof]] as const;
/** The wall of a bay, open where a door goes through it. */
function drawDoorWall(m: CitySolids, site: ColosseumSite, bay: number, [radius, foot, top]: (typeof DOOR_WALLS)[number], paint: Material, shade: readonly number[]): void {
  const [nx, nz] = site.outward(bay), light = facing([-nx, -nz]), d = depthOf(radius), [x0, , z0] = site.at(bay - .5, d, 0), [x1, , z1] = site.at(bay + .5, d, 0);
  // Straight from one end of the bay to the other, as the floor before it: on the arc a slit would open between them.
  const p = (t: number, h: number, deep = 0): Point3 => [x0 + (x1 - x0) * (t + .5) + nx * deep / CITY_UNIT, site.y0 + h / CITY_UNIT, z0 + (z1 - z0) * (t + .5) + nz * deep / CITY_UNIT];
  // Darker toward its foot, at each height the same in every piece.
  const dim = (h: number, k: number): number => shade[k]! + (shade[k + 2]! - shade[k]!) * (h - foot) / (top - foot);
  const piece = (from: number, to: number, h0: number, h1 = top, own = paint): void => { if (to - from > 1e-4) m.face([p(from, h0), p(to, h0), p(to, h1), p(from, h1)], own, light, [dim(h0, 0), dim(h0, 1), dim(h1, 0), dim(h1, 1)]); };
  const long = Math.hypot(x1 - x0, z1 - z0) * CITY_UNIT, wide = GATE_HOLE.half / long;
  let from = -.5;
  for (const door of SEAT_DOORS) {
    const off = ((door.bay - bay + BAYS * 1.5) % BAYS) - BAYS / 2;
    if (door.radius !== radius || Math.abs(off) > .5 + wide) continue;
    const [a, b] = [Math.max(-.5, off - wide), Math.min(.5, off + wide)];
    piece(from, a, foot); piece(a, b, foot + GATE_HOLE.high); from = b;
  }
  if (radius !== HIGH_WALL.radius || SEAT_DOORS.some((door) => door.radius === radius && door.bay === bay)) { piece(from, .5, foot); return; }
  // Windows light the passage behind the high wall, between its doors: one in a bay, let into the wall in a frame of marble.
  const { half, low, high, frame, deep } = WINDOW, w = half / long, f = (half + frame) / long;
  piece(from, -f, foot); piece(f, .5, foot); piece(-f, f, foot, low - frame); piece(-f, f, high + frame);
  /** The four sides of a hole `out` metres wider than the window: from one depth to another, or as wide as to another hole. */
  const round = (out0: number, deep0: number, out1: number, deep1: number, shade: number): void => {
    const at = (k: number, out: number, back: number): Point3 => p((k === 1 || k === 2 ? 1 : -1) * (half + out) / long, k > 1 ? high + out : low - out, back);
    for (let k = 0; k < 4; k++) m.face([at(k, out0, deep0), at((k + 1) % 4, out0, deep0), at((k + 1) % 4, out1, deep1), at(k, out1, deep1)], MARBLE, light * shade * (out0 === out1 ? [.8, .75, .45, .75][k]! : 1));
  };
  // Its outer side, a broad band, a step back, a narrow band, and the sides of the hole.
  round(frame, 0, frame, -CLEAR, 1.1); round(frame, -CLEAR, .1, -CLEAR, 1.12); round(.1, -CLEAR, .1, -.04, 1); round(.1, -.04, 0, -.04, 1.04); round(0, -.04, 0, deep, .95);
  m.face([p(-w, low, deep), p(w, low, deep), p(w, high, deep), p(-w, high, deep)], DARK, 1);
}
/** A window of the high wall: half its width, its heights, how wide its frame is and how far back it is dark, metres. */
export const WINDOW = { half: .62, low: 27.6, high: 29.4, frame: .32, deep: .4 } as const;

function drawWalks(ring: Ring): void {
  const second = RANKS[2]!, third = RANKS[3]!;
  ring(WALKWAY.to, WALKWAY.top, second.radius[0], WALKWAY.top, MARBLE);
  ring(HIGH_WALL.radius - .35, HIGH_WALL.top - .7, HIGH_WALL.radius - .35, HIGH_WALL.top, MARBLE);
  // The ledge rests on a sloping moulding: a level underside flickers for an eye at its height.
  ring(HIGH_WALL.radius, HIGH_WALL.top - .95, HIGH_WALL.radius - .35, HIGH_WALL.top - .7, MARBLE_SHADE, .75);
  ring(HIGH_WALL.radius - .35, HIGH_WALL.top, third.radius[0], HIGH_WALL.top, MARBLE);
  ring(COLONNADE.wall, COLONNADE.floor, RANKS[4]!.radius[0], COLONNADE.floor, STONE);
}

// What the columns carry (colosseum-plain.ts, colosseum-stones.ts), the planks they stand before, and the roof.
function drawColonnade(ring: Ring): void {
  const { columns, capital, roof, back } = COLONNADE, eave = columns - 1.1;
  ring(RANKS[4]!.radius[1], RANKS[4]!.height[1], back, RANKS[4]!.height[1], WOOD);
  ring(columns - .5, capital, columns - .5, capital + .9, MARBLE);
  ring(columns - .5, capital, columns + .5, capital, MARBLE_SHADE, .55);
  ring(eave, capital + .9, eave, roof + .1, WOOD_SHADE);
  ring(columns - .5, capital + .9, eave, capital + .9, WOOD_SHADE, .55);
  ring(eave, roof + .1, back, TOP + .1, ROOF);
  ring(columns + .5, capital + .6, back, roof, WOOD_SHADE, .5);
  ring(back, TOP + .1, depthEdge, TOP + .1, STONE);
}
/** The inner edge of the outside wall's cornice, as a radius. */
const depthEdge = 77.8;

/** The steps between the seats: half their width, and from and to which radius and height each reaches. */
export const AISLE_HALF = .55;
export function aisleSteps(rank: Rank, bay: number): readonly { readonly r0: number; readonly r1: number; readonly h0: number; readonly h1: number }[] {
  const high = (rank.height[1] - rank.height[0]) / rank.rows, cut = cuttingAt(rank, bay);
  return Array.from({ length: rank.rows }, (_, row) => row).filter((row) => !(cut && row >= cut.row && row <= cut.row + CUT_ROWS))
    .map((row) => { const { radius, height, depth } = rowAt(rank, row); return { r0: radius - depth * .5, r1: radius, h0: height - high, h1: height - high * .5 }; });
}
/** Steps half as high as a seat, in the rows of one bay. */
function drawAisle(m: CitySolids, site: ColosseumSite, rank: Rank, bay: number): void {
  const [paint, front] = seatsAt(site, bay, rank);
  for (const { r0, r1: radius, h0, h1 } of aisleSteps(rank, bay)) {
    const p = (side: number, r: number, h: number): Point3 => across(site, bay, side * AISLE_HALF, r, h);
    m.face([p(-1, r0, h0), p(1, r0, h0), p(1, r0, h1), p(-1, r0, h1)], front, .8);
    m.face([p(-1, r0, h1), p(1, r0, h1), p(1, radius, h1), p(-1, radius, h1)], paint, .9);
  }
}

// The sand over its boards, the trapdoors of the lifts in it, and the doors in the wall round it.
/** The sand and its trapdoors are the first corners of the model: a show with ships leaves them out. */
export const SAND_CORNERS = 3 * BAYS + 30 * (fourfold(NICHES).length + fourfold(RAMPS).length);
function drawArena(m: CitySolids, site: ColosseumSite): void {
  const rim = Array.from({ length: BAYS }, (_, i): Point3 => site.at(i, depthOf(PODIUM.front), SAND)), middle = site.put(0, 0, SAND);
  for (let i = 0; i < BAYS; i++) m.face([middle, rim[i]!, rim[(i + 1) % BAYS]!], SAND_PAINT, .98, [1, .93, .93]);
  // A trapdoor stands a hand over the sand, which is swept up against it.
  const hatch = (u: number, v: number, w: number, d: number): void => {
    const corner = (k: number, out: number, h: number): Point3 => site.put(u + (k === 1 || k === 2 ? 1 : -1) * (w + out), v + (k > 1 ? 1 : -1) * (d + out), SAND + h);
    m.face([0, 1, 2, 3].map((k) => corner(k, 0, CLEAR)), BOARD, .93);
    for (let k = 0; k < 4; k++) m.face([corner(k, .3, 0), corner((k + 1) % 4, .3, 0), corner((k + 1) % 4, 0, CLEAR), corner(k, 0, CLEAR)], SAND_PAINT, .92);
  };
  for (const [u, v] of fourfold(NICHES)) hatch(u, v, .55, .55);
  for (const [u, v] of fourfold(RAMPS)) hatch(u, v, 1.55, 1);
  // The two doors under the boxes are let into those (colosseum-box.ts).
  for (const bay of [...ARENA_DOORS.filter((door) => door !== GATE.emperor && door !== GATE.giver), GATE.dead, GATE.parade]) {
    const gate = bay === GATE.dead || bay === GATE.parade, half = gate ? 1.5 : .55, high = gate ? 3.4 : 2, wide = half + .25;
    // Clear of the wall, which runs straight from bay to bay, and of the stones at its foot, a tenth of a metre before it.
    const face = PODIUM.front - straightBefore(site, bay, PODIUM.front, wide) - .1 - CLEAR, p = (s: number, h: number, out = 0): Point3 => across(site, bay, s, face - out, SAND + h);
    m.face([p(-wide, 0), p(wide, 0), p(wide, high + .3), p(-wide, high + .3)], MARBLE_SHADE, 1);
    m.face([p(-half, 0, CLEAR), p(half, 0, CLEAR), p(half, high, CLEAR), p(-half, high, CLEAR)], gate ? DARK : WOOD_SHADE, .8);
    for (const s of [-half, half]) m.face([p(s, 0), p(s, 0, CLEAR), p(s, high, CLEAR), p(s, high)], MARBLE_SHADE, .7);
    m.face([p(-half, high), p(half, high), p(half, high, CLEAR), p(-half, high, CLEAR)], MARBLE_SHADE, .9);
    // Its own sides, back to the wall.
    for (const s of [-wide, wide]) m.face([p(s, 0), p(s, 0, -.3), p(s, high + .3, -.3), p(s, high + .3)], MARBLE_SHADE, .8);
    m.face([p(-wide, high + .3), p(wide, high + .3), p(wide, high + .3, -.3), p(-wide, high + .3, -.3)], MARBLE_SHADE, 1);
  }
}

/** Is a place in metres on the sand? */
export const onSand = (u: number, v: number): boolean => { const { a, b } = axes(depthOf(PODIUM.front)); return (u / a) ** 2 + (v / b) ** 2 < 1; };
