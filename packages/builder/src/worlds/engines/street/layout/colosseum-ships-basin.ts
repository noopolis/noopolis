// The arena of the year 80 while it is a basin: no rooms under it yet, a floor of boards on uprights that can be taken
// away (the holes for the uprights are in the ground under the later walls), a lining of mortar that holds water, and at
// both ends of the long axis the opening of the gallery where the ships lay. Attested by the excavators: the timber floor
// and the galleries as docks. Inferred: the depth of the basin, its lining and how the boards went away.
import { ancientPaint, type CitySolids } from "../../../shared/layout/index.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { across, ringOf } from "./colosseum-place.ts";
import { ARENA_A, ARENA_B, BAYS, depthOf, GATE, PODIUM, SAND, type ColosseumSite } from "./colosseum-plan.ts";
import { OPEN_DOORS } from "./colosseum-ships-crew.ts";
import { BASIN, WATER_TOP } from "./colosseum-ships-plan.ts";
import type { Point3 } from "./street-path-types.ts";

const MORTAR = ancientPaint("cocciopesto", "#b08a72"), DAMP = ancientPaint("cocciopesto", "#8a6d5c"), FLOOR = ancientPaint("cocciopesto", "#a3826d"), SOCKET = "#2b211b", KERB = ancientPaint("limestone", "#cbbfa6");
const SAND_TOP = "#bca67d", PLANK = ancientPaint("timber", "#7d6243"), BEAM = ancientPaint("timber", "#5f4930"), DARK = "#120e0b", JAMB = ancientPaint("limestone", "#d3c8b0");
/** Half the width of a dock's opening, and how high it is over the arcade floor. */
export const DOCK = { half: 2.6, top: 2.1 } as const;
/** Metres between the uprights that carry the boards. */
const GRID = 4.2;

/** The small doors in the wall for the men of the arena and the swimmers: half their width and their top that lead up to them. */
const DOOR = { half: .55, top: SAND + 2 } as const, TREADS = 5;

/** Half the width of the arena at `u` metres along it. */
export const reachAt = (u: number): number => ARENA_B * Math.sqrt(Math.max(0, 1 - (u / ARENA_A) ** 2));

export function drawBasin(m: CitySolids, site: ColosseumSite): void {
  const rim = Array.from({ length: BAYS }, (_, i): Point3 => site.at(i, depthOf(PODIUM.front), BASIN)), middle = site.put(0, 0, BASIN);
  for (let i = 0; i < BAYS; i++) {
    m.face([middle, rim[i]!, rim[(i + 1) % BAYS]!], FLOOR, .95, [1, .78, .78]);
    const ring = ringOf(m, site, i), out = PODIUM.front + .02;
    ring(out, BASIN, out, WATER_TOP, DAMP, undefined, [.7, .7, .92, .92]);
    ring(out, WATER_TOP, out, SAND - .22, MORTAR);
    ring(out - .14, SAND - .22, out - .14, SAND, KERB);
    ring(out - .14, SAND, out + .1, SAND, KERB, 1.02);
  }
  for (const [u, v] of uprights()) m.face([[-.3, -.3], [.3, -.3], [.3, .3], [-.3, .3]].map(([a, b]) => site.put(u + a!, v + b!, BASIN + .015)), SOCKET, 1);
  for (const bay of [GATE.dead, GATE.parade]) drawDock(m, site, bay);
  for (const bay of OPEN_DOORS) drawDoor(m, site, bay);
}

/** The arch of a dock in its frame of stone, bent with the wall. */
function drawDock(m: CitySolids, site: ColosseumSite, bay: number): void {
  const depth = depthOf(PODIUM.front - .24), [ax, , az] = site.at(bay - .5, depth, 0), [bx, , bz] = site.at(bay + .5, depth, 0), wide = Math.hypot(bx - ax, bz - az) * CITY_UNIT, { half, top } = DOCK, FRAME = .4, PARTS = 12;
  const p = (s: number, h: number): Point3 => site.at(bay + s / wide, depth, h), arch = (s: number): number => top - .9 + .9 * Math.sqrt(Math.max(0, 1 - (s / half) ** 2));
  const strip = (a: number, b: number, low: (s: number) => number, high: (s: number) => number, paint: typeof JAMB | typeof DARK): void => { m.face([p(a, low(a)), p(b, low(b)), p(b, high(b)), p(a, high(a))], paint, 1); };
  for (let k = 0; k < PARTS; k++) {
    const a = -half * Math.cos(k * Math.PI / PARTS), b = -half * Math.cos((k + 1) * Math.PI / PARTS);
    strip(a, b, () => BASIN, arch, DARK);
    strip(a, b, arch, () => top + FRAME, JAMB);
  }
  for (const side of [-1, 1]) strip(side * half, side * (half + FRAME), () => BASIN, () => top + FRAME, JAMB);
}

/** A door that stands open, and wooden steps from under the water up to its sill. */
function drawDoor(m: CitySolids, site: ColosseumSite, bay: number): void {
  const face = PODIUM.front - .19, p = (s: number, h: number, out = 0): Point3 => across(site, bay, s, face - out, h), { half, top } = DOOR, rise = (SAND - WATER_TOP + .9) / TREADS, RUN = .13;
  m.face([p(-half, SAND), p(half, SAND), p(half, top), p(-half, top)], DARK, 1);
  for (let k = 0; k < TREADS; k++) {
    const h = SAND - k * rise, near = k * RUN, far = near + RUN;
    m.face([p(-half, h, near), p(half, h, near), p(half, h, far), p(-half, h, far)], PLANK, 1.05);
    m.face([p(-half, h - rise, far), p(half, h - rise, far), p(half, h, far), p(-half, h, far)], PLANK, .8);
    for (const s of [-half, half]) m.face([p(s, BASIN, near), p(s, BASIN, far), p(s, h, far), p(s, h, near)], BEAM, .75);
  }
}

function* uprights(): Generator<readonly [number, number]> {
  for (let u = -ARENA_A + 3; u < ARENA_A; u += GRID) for (let v = -ARENA_B + 1.9; v < ARENA_B; v += GRID) if (Math.abs(v) < reachAt(u) - 1 && Math.abs(Math.abs(u) - 39) > 2) yield [u, v];
}

/** What is left of the floor when `away` of it (0 to 1) is gone: the boards with their sand, open from the middle to both ends. */
export function drawBoards(m: CitySolids, site: ColosseumSite, away: number): void {
  const from = away * ARENA_A, STEP = 1.6;
  if (from >= ARENA_A - .4) return;
  for (const side of [-1, 1]) {
    const cuts = [from];
    for (let u = Math.ceil((from + .2) / STEP) * STEP; u < ARENA_A - .1; u += STEP) cuts.push(u);
    cuts.push(ARENA_A - .05);
    cuts.slice(1).forEach((b, i) => {
      const a = cuts[i]!, va = reachAt(a), vb = reachAt(b), p = (u: number, v: number, h = SAND): Point3 => site.put(side * u, v, h);
      m.face([p(a, -va), p(b, -vb), p(b, vb), p(a, va)], SAND_TOP, .97, [.95, .93, .93, .95]);
      // Seen from below through the open middle: the boards on their beams.
      m.face([p(a, -va, SAND - .3), p(b, -vb, SAND - .3), p(b, vb, SAND - .3), p(a, va, SAND - .3)], PLANK, i % 2 ? .5 : .58);
    });
    const v = reachAt(from), q = (s: number, h: number, back = 0): Point3 => site.put(side * (from + back), s, h);
    m.face([q(-v, SAND - .08), q(v, SAND - .08), q(v, SAND), q(-v, SAND)], SAND_TOP, .8);
    m.face([q(-v, SAND - .3), q(v, SAND - .3), q(v, SAND - .08), q(-v, SAND - .08)], PLANK, .85);
    for (const back of [.35, GRID + .35]) if (from + back < ARENA_A - 2) for (let s = -Math.floor(v / GRID) * GRID; s < v - .4; s += GRID) for (const [ds, db] of [[-.14, 0], [.14, 0], [0, -.14], [0, .14]] as const) {
      const wide = ds ? [[ds, -.14], [ds, .14]] : [[-.14, db], [.14, db]];
      m.face([q(s + wide[0]![0]!, BASIN, back + wide[0]![1]!), q(s + wide[1]![0]!, BASIN, back + wide[1]![1]!), q(s + wide[1]![0]!, SAND - .3, back + wide[1]![1]!), q(s + wide[0]![0]!, SAND - .3, back + wide[0]![1]!)], BEAM, db ? .8 : .62);
    }
  }
}

/** The water as one sheet at the height of the arcade floor, to be lowered to where it stands: ten floats a corner, as the ground of a hilly city has them. */
export function basinWater(site: ColosseumSite, colour: readonly number[], code: number): Float32Array {
  const out: number[] = [], corner = ([x, y, z]: Point3): void => { out.push(x, y, z, colour[0]!, colour[1]!, colour[2]!, code, 0, 1, 0); };
  const at = (i: number): Point3 => site.at(i, depthOf(PODIUM.front), 0);
  for (let i = 0; i < BAYS; i++) for (const p of [site.put(0, 0, 0), at(i), at(i + 1)]) corner(p);
  return Float32Array.from(out);
}
