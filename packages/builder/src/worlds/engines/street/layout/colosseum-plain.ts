// What near eyes see as carved stone (colosseum-stones.ts), in plain faces for an eye too far to tell and until the stones
// are in: the columns of the top colonnade, the capitals of the two boxes, the cuttings and doors to the seats, and the floors of the walkways. And the
// floors with their slabs in rings, which only near eyes get.
import { ancientPaint, type CitySolids, type Material } from "../../../shared/layout/index.ts";
import { facing } from "./city-landmark-kit.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { drawBoxCapitals } from "./colosseum-box.ts";
import { AISLE_HALF, aisleSteps } from "./colosseum-cavea.ts";
import { drawArenaNets } from "./colosseum-podium.ts";
import { across, CLEAR, ringOf, straightBefore } from "./colosseum-place.ts";
import { AISLES, BAYS, COLONNADE, CUT_HALF, cuttingBay, cuttingEnd, depthOf, HIGH_WALL, RANKS, SEAT_DOORS, WALKWAY, type ColosseumSite, type SeatDoor } from "./colosseum-plan.ts";
import { CAPITAL, CUTTINGS, GATE_REACH, PARAPET, SHAFT, slopeBeside } from "./colosseum-stones.ts";
import type { Point3 } from "./street-path-types.ts";

const STEP = ancientPaint("whiteMarble", "#cbc3b5"), STEP_WOOD = ancientPaint("timber", "#6d4f35");
const MARBLE = ancientPaint("whiteMarble", "#e0d9cc"), CARVED = ancientPaint("whiteMarble", "#e8e2d6"), STONE = ancientPaint("limestone", "#cfc4b4"), FLOOR = ancientPaint("plaster", "#c9bda9"), GRANITE = ancientPaint("plaster", "#9d9389"), DARK = "#2b241d", OAK = ancientPaint("timber", "#5a4129"), JOINT = "#8d8170";
/** The level rings one walks on: from and to which radius, and how high. */
const WALKS = [[RANKS[1]!.radius[1], WALKWAY.to, WALKWAY.floor], [RANKS[2]!.radius[1], HIGH_WALL.radius, HIGH_WALL.from], [RANKS[3]!.radius[1], COLONNADE.wall, RANKS[3]!.height[1]]] as const;

export function drawColosseumPlain(m: CitySolids, site: ColosseumSite): void {
  for (let bay = 0; bay < BAYS; bay++) {
    const ring = ringOf(m, site, bay);
    for (const [from, to, h] of WALKS) ring(from, h, to, h, FLOOR, .93);
    drawColumn(m, site, bay);
  }
  for (const door of CUTTINGS) drawCutting(m, site, door);
  for (const door of SEAT_DOORS) if (door.kind === "wall") {
    const before = straightBefore(site, door.bay, door.radius, GATE_REACH), plate = (s0: number, s1: number, h0: number, h1: number, out: number, paint: Material): void => { const p = (s: number, h: number): Point3 => across(site, door.bay, s, door.radius - before - out, door.floor + h); m.face([p(s0, h0), p(s1, h0), p(s1, h1), p(s0, h1)], paint, 1); };
    // Behind the hole in the wall.
    plate(-.95, .95, 0, 2.05, -.2, door.radius === COLONNADE.back ? OAK : DARK);
    for (const s of [-1, 1]) plate(s * .7, s * .865, 0, 1.84, CLEAR, MARBLE);
    plate(-.95, .95, 1.84, 2.07, .01 + CLEAR, MARBLE);
  }
  drawBoxCapitals(m, site);
}

/** The floors in slabs along the rows, the sides of the steps between them, and the nets of the arena, for a near eye. */
export function drawColosseumPaved(m: CitySolids, site: ColosseumSite): void {
  for (let bay = 0; bay < BAYS; bay++) {
    const ring = ringOf(m, site, bay);
    for (const [k, [from, to, h]] of WALKS.entries()) {
      ring(from, h - CLEAR, to, h - CLEAR, JOINT, .7);
      const rows = Math.max(1, Math.round((to - from) / .82)), deep = (to - from) / rows, [x0, , z0] = site.at(bay - .5, depthOf(from), h), [x1, , z1] = site.at(bay + .5, depthOf(from), h);
      const long = Math.max(2, Math.round(Math.hypot(x1 - x0, z1 - z0) * CITY_UNIT / 1.25)), gap = .004 / (Math.hypot(x1 - x0, z1 - z0) * CITY_UNIT);
      for (let row = 0; row < rows; row++) {
        const lay = (row % 2) * .5 + .14 * Math.sin(bay * 7.1 + row * 2.3 + k), d0 = depthOf(from + deep * row + .004), d1 = depthOf(from + deep * (row + 1) - .004);
        // No joint close to the end of the bay: the sliver beside it would stay open.
        const joints = [-.5, ...Array.from({ length: long + 1 }, (_, i) => (i + lay) / long - .5).filter((t) => Math.abs(t) < .46), .5];
        for (let i = 0; i + 1 < joints.length; i++) {
          const a = joints[i]! + gap, b = joints[i + 1]! - gap, tone = .9 + .09 * Math.abs(Math.sin(bay * 12.9 + row * 78.2 + i * 37.7 + k));
          m.face([site.at(bay + a, d0, h), site.at(bay + b, d0, h), site.at(bay + b, d1, h), site.at(bay + a, d1, h)], FLOOR, tone);
        }
      }
    }
  }
  for (const rank of RANKS) for (const bay of AISLES[rank.id]) for (const { r0, r1, h0, h1 } of aisleSteps(rank, bay)) for (const s of [-1, 1]) {
    const p = (r: number, h: number): Point3 => across(site, bay, s * AISLE_HALF, r, h);
    m.face([p(r0, h0), p(r1, h0), p(r1, h1), p(r0, h1)], rank.id === "wood" ? STEP_WOOD : STEP, .7);
  }
  drawArenaNets(m, site);
}

function drawColumn(m: CitySolids, site: ColosseumSite, bay: number): void {
  const { columns, floor, capital } = COLONNADE, [x, , z] = site.at(bay, depthOf(columns), 0), u = CITY_UNIT, y = (h: number): number => site.y0 + h / u, [nx, nz] = site.outward(bay), yaw = Math.atan2(nz, nx), foot = capital - CAPITAL;
  const tube = (r0: number, h0: number, r1: number, h1: number, paint: Material): void => {
    for (let j = 0; j < 8; j++) {
      const a = j * Math.PI / 4, p = (t: number, r: number, h: number): Point3 => [x + r * Math.cos(t) / u, y(h), z + r * Math.sin(t) / u];
      m.face([p(a, r0, h0), p(a + Math.PI / 4, r0, h0), p(a + Math.PI / 4, r1, h1), p(a, r1, h1)], paint, facing([Math.cos(a + Math.PI / 8), Math.sin(a + Math.PI / 8)]));
    }
  };
  m.box(x, y(floor), z, 1.4 / u, .15 / u, 1.4 / u, MARBLE, yaw);
  tube(.6, floor + .15, .52, floor + .45, MARBLE);
  tube(SHAFT, floor + .45, SHAFT * .9, foot, GRANITE);
  tube(SHAFT * .95, foot, .68, capital - .2, CARVED);
  m.box(x, y(capital - .2), z, 1.2 / u, .2 / u, 1.2 / u, CARVED, yaw);
}

// A cutting between the rows with a dark door at its end, and slabs beside it and over the door that keep people from falling.
function drawCutting(m: CitySolids, site: ColosseumSite, door: SeatDoor): void {
  const { rise, first } = slopeBeside(door), r1 = cuttingEnd(door), begin = door.radius + .9, [nx, nz] = site.outward(door.bay, depthOf(door.radius)), light = facing([-nx, -nz]), beside = facing([-nz, nx]);
  const p = (s: number, r: number, h: number): Point3 => site.at(cuttingBay(door, r, s), depthOf(r), door.floor + h), slope = (r: number): number => first + (r - door.radius) * rise, top = slope(r1) + PARAPET.high;
  m.face([p(-CUT_HALF, door.radius, 0), p(CUT_HALF, door.radius, 0), p(CUT_HALF, r1, 0), p(-CUT_HALF, r1, 0)], FLOOR, .9);
  const plate = (s0: number, s1: number, h0: number, h1: number, out: number, paint: Material, tone: number): void => { m.face([p(s0, r1 - out, h0), p(s1, r1 - out, h0), p(s1, r1 - out, h1), p(s0, r1 - out, h1)], paint, tone); };
  plate(-.7, .7, 0, 2.1, .02, DARK, 1); plate(-CUT_HALF, CUT_HALF, 2.02, 2.36, .04 + CLEAR, MARBLE, light); plate(-PARAPET.outer, PARAPET.outer, 2.3, top, .04 + CLEAR, CARVED, light);
  for (const s of [-1, 1]) {
    plate(s * .64, s * CUT_HALF, 0, 2.02, .03 + CLEAR, MARBLE, light * .9);
    m.face([p(s * CUT_HALF, door.radius, 0), p(s * CUT_HALF, r1, 0), p(s * CUT_HALF, r1, slope(r1)), p(s * CUT_HALF, begin, slope(begin)), p(s * CUT_HALF, door.radius, first)], STONE, beside * .85, [.72, .72, 1, 1, 1]);
    for (const [a, under] of [[PARAPET.inner, 0], [PARAPET.outer, .3]] as const) m.face([p(s * a, begin, slope(begin) - under), p(s * a, r1, slope(r1) - under), p(s * a, r1, top), p(s * a, begin, slope(begin) + PARAPET.high)], CARVED, beside, [.8, .8, 1, 1]);
    m.face([p(s * PARAPET.inner, begin, slope(begin) + PARAPET.high), p(s * PARAPET.outer, begin, slope(begin) + PARAPET.high), p(s * PARAPET.outer, r1, top), p(s * PARAPET.inner, r1, top)], CARVED, 1);
    m.face([p(s * PARAPET.inner, begin, slope(begin) - .3), p(s * PARAPET.outer, begin, slope(begin) - .3), p(s * PARAPET.outer, begin, slope(begin) + PARAPET.high), p(s * PARAPET.inner, begin, slope(begin) + PARAPET.high)], CARVED, light);
  }
}
