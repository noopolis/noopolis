// The parts civic buildings are made of: plinths and steps, columns, gables facing the street, drums, domes, arena
// rings and window rows. Solids only, in metres with Y up; a lot's `front` is the street side along Z (+1 or -1).
import { illuminated, placeFixture } from "../../../shared/layout/index.ts";
import type { CitySolids, Material } from "../../../shared/layout/index.ts";
import type { Point3 } from "./street-path-types.ts";

// Where a civic model stands: its centre, street side, footprint, ground height, the floors its plan holds and a seed.
export interface CivicLot { x: number; z: number; front: number; width: number; depth: number; y: number; floors: number; seed: number }
// What a model reports back: its roof height (from the ground) and where a name or marker sits above it.
export interface CivicBuilt { top: number; anchor: Point3 }
export type CivicBuilder = (m: CitySolids, lot: CivicLot) => CivicBuilt;

const TAU = Math.PI * 2;

/** A stepped platform under the whole footprint with a flight of steps on the street side. Returns its top. */
export function plinth(m: CitySolids, lot: CivicLot, width: number, depth: number, steps: number, stone: Material, rise = .14): number {
  const { x, z, front, y } = lot;
  for (let i = 0; i < steps; i++)
    m.box(x, y + i * rise, z - front * i * .09, width - i * .22, rise, depth - i * .18, stone);
  const top = y + steps * rise;
  for (let i = 0; i < steps; i++)
    m.box(x, y + i * rise, z + front * (depth / 2 + (steps - i) * .2 - .1), width * .46, rise, .22, stone);
  return top;
}

/** A row of columns from x0 to x1 at depth z, each with a base and a capital. */
export function colonnade(m: CitySolids, x0: number, x1: number, z: number, y: number, h: number, count: number,
  shaft: Material, cap: Material = shaft, thick = .26): void {
  for (let i = 0; i < count; i++) {
    const x = count === 1 ? (x0 + x1) / 2 : x0 + (x1 - x0) * i / (count - 1);
    m.box(x, y, z, thick * 1.45, .12, thick * 1.45, cap);
    m.box(x, y + .12, z, thick, h - .26, thick, shaft);
    m.box(x, y + h - .14, z, thick * 1.55, .14, thick * 1.55, cap);
  }
}

/** Columns down both long sides of a footprint, as a peristyle. */
export function peristyle(m: CitySolids, x: number, z: number, width: number, depth: number, y: number, h: number,
  across: number, along: number, shaft: Material, cap: Material = shaft): void {
  for (const side of [-1, 1]) colonnade(m, x - width / 2, x + width / 2, z + side * depth / 2, y, h, across, shaft, cap);
  for (const side of [-1, 1]) {
    for (let i = 1; i < along - 1; i++) {
      const zz = z - depth / 2 + depth * i / (along - 1);
      colonnade(m, x + side * width / 2, x + side * width / 2, zz, y, h, 1, shaft, cap);
    }
  }
}

/** A gabled roof whose ridge runs toward the street, so the triangle (pediment) faces the street. */
export function streetGable(m: CitySolids, x: number, y: number, z: number, width: number, rise: number, depth: number,
  roof: Material, tympanum: Material): void {
  const l = x - width / 2, r = x + width / 2, n = z - depth / 2, f = z + depth / 2;
  m.face([[l, y, n], [x, y + rise, n], [x, y + rise, f], [l, y, f]], roof, .8);
  m.face([[r, y, n], [x, y + rise, n], [x, y + rise, f], [r, y, f]], roof);
  for (const zz of [n, f]) m.face([[l, y, zz], [x, y + rise, zz], [r, y, zz]], tympanum, .9);
}

/** An upright prism with `sides` faces and a flat top. */
export function drum(m: CitySolids, x: number, y: number, z: number, r: number, h: number, color: Material, sides = 12, rz = r): void {
  const at = (i: number, yy: number): Point3 => [x + r * Math.cos(i * TAU / sides), yy, z + rz * Math.sin(i * TAU / sides)];
  for (let i = 0; i < sides; i++)
    m.face([at(i, y), at(i + 1, y), at(i + 1, y + h), at(i, y + h)], color, .72 + .2 * Math.cos(i * TAU / sides - .8));
  m.oval(x, y + h, z, r, rz, color, sides);
}

/** A dome of stacked rings on a circle of radius r. */
export function dome(m: CitySolids, x: number, y: number, z: number, r: number, color: Material, rise = r, sides = 12): void {
  const rings = 4;
  const ring = (k: number): [number, number] => [r * Math.cos(k * Math.PI / 2 / rings), y + rise * Math.sin(k * Math.PI / 2 / rings)];
  for (let k = 0; k < rings; k++) {
    const [r0, y0] = ring(k), [r1, y1] = ring(k + 1);
    for (let i = 0; i < sides; i++) {
      const a = i * TAU / sides, b = (i + 1) * TAU / sides;
      const light = .74 + .18 * Math.cos(a - .8) + k * .03;
      m.face([[x + r0 * Math.cos(a), y0, z + r0 * Math.sin(a)], [x + r0 * Math.cos(b), y0, z + r0 * Math.sin(b)],
        [x + r1 * Math.cos(b), y1, z + r1 * Math.sin(b)], [x + r1 * Math.cos(a), y1, z + r1 * Math.sin(a)]], color, light);
    }
  }
}

/** A ring of wall segments around an oval: the outside of an arena or a round tower. Arches are darker bays. */
export function ovalWall(m: CitySolids, x: number, y: number, z: number, rx: number, rz: number, h: number, color: Material,
  sides = 20, bays?: Material, tiers = 1): void {
  const at = (i: number, yy: number, s = 1): Point3 => [x + rx * s * Math.cos(i * TAU / sides), yy, z + rz * s * Math.sin(i * TAU / sides)];
  for (let i = 0; i < sides; i++) {
    const light = .72 + .2 * Math.cos(i * TAU / sides - .8);
    m.face([at(i, y), at(i + 1, y), at(i + 1, y + h), at(i, y + h)], color, light);
    if (!bays) continue;
    for (let t = 0; t < tiers; t++) {
      const y0 = y + h * (t + .18) / tiers, y1 = y + h * (t + .78) / tiers;
      m.face([at(i + .25, y0, 1.004), at(i + .75, y0, 1.004), at(i + .75, y1, 1.004), at(i + .25, y1, 1.004)], bays, light);
    }
  }
}

/** Stepped seating inside an oval, falling from the rim to an arena floor. */
export function terraces(m: CitySolids, x: number, y: number, z: number, rx: number, rz: number, rows: number, top: number,
  seats: Material, floor: Material, sides = 20): void {
  // Each row is a ring: a tread at its height and a riser down to the next row, so every row shows from above.
  const at = (i: number, s: number, yy: number): Point3 => [x + rx * s * Math.cos(i * TAU / sides), yy, z + rz * s * Math.sin(i * TAU / sides)];
  const step = (top - y) / (rows + 1);
  for (let k = 0; k < rows; k++) {
    const outer = 1 - k * .1, inner = outer - .1, yy = top - k * step;
    for (let i = 0; i < sides; i++) {
      m.face([at(i, outer, yy), at(i + 1, outer, yy), at(i + 1, inner, yy), at(i, inner, yy)], seats, k % 2 ? .9 : 1);
      m.face([at(i, inner, yy), at(i + 1, inner, yy), at(i + 1, inner, yy - step), at(i, inner, yy - step)], seats, .7);
    }
  }
  m.oval(x, top - rows * step + .01, z, rx * (1 - rows * .1), rz * (1 - rows * .1), floor, sides);
}

/** A row of windows across the street face at height y, lit at random after dusk. */
export function windowRow(m: CitySolids, x: number, faceZ: number, front: number, y: number, span: number, count: number,
  frame: Material, glass: string, seed: number, w = .5, h = .66): void {
  for (let i = 0; i < count; i++) {
    const xx = x - span / 2 + span * (i + .5) / count;
    m.box(xx, y, faceZ, w + .1, h + .1, .06, frame);
    m.box(xx, y + .05, faceZ + front * .035, w - .04, h - .04, .04, illuminated(glass, (i + seed) % 3 === 0));
  }
}

/** Windows down both sides of a block of the given width and depth. */
export function sideWindows(m: CitySolids, x: number, z: number, width: number, depth: number, y: number, count: number,
  frame: Material, glass: string, seed: number): void {
  for (const side of [-1, 1])
    for (let i = 0; i < count; i++) {
      const zz = z - depth / 2 + depth * (i + .5) / count;
      m.box(x + side * (width / 2 + .02), y, zz, .05, .7, .52, frame);
      m.box(x + side * (width / 2 + .05), y + .05, zz, .03, .58, .4, illuminated(glass, (i + seed + side) % 4 === 0));
    }
}

/** A round clock face on the street side of a tower. */
export function clockFace(m: CitySolids, x: number, y: number, faceZ: number, front: number, r: number): void {
  m.face(Array.from({ length: 12 }, (_, i): Point3 => [x + r * Math.cos(i * TAU / 12), y + r * Math.sin(i * TAU / 12), faceZ]), "#f6ecd0");
  m.box(x - .01, y, faceZ + front * .02, .05, r * .75, .02, "#3c4746");
  m.box(x, y - .02, faceZ + front * .02, r * .55, .05, .02, "#3c4746");
}

/** A flag on a pole standing at (x, z). */
export function flag(m: CitySolids, x: number, y: number, z: number, h: number, cloth: Material): void {
  m.box(x, y, z, .07, h, .07, "#c9c6b8");
  m.box(x + .32, y + h - .5, z, .58, .38, .03, cloth);
}

/** A door in the street face: a dark leaf under a lintel. */
export function door(m: CitySolids, x: number, y: number, faceZ: number, front: number, w: number, h: number, leaf: Material,
  lintel: Material): void {
  m.box(x, y, faceZ + front * .02, w, h, .08, leaf);
  m.box(x, y + h, faceZ + front * .05, w + .3, .14, .16, lintel);
}

/** A low shrub hedge or garden bed along the street. */
export function planters(m: CitySolids, x: number, z: number, span: number, count: number, y: number, leaf: Material): void {
  for (let i = 0; i < count; i++) {
    const xx = x - span / 2 + span * (i + .5) / count;
    if (placeFixture(m, "planter", [xx, y, z], Math.PI / 2, {
      scale: [.73, .68, .73], colors: { leaf: typeof leaf === "string" ? leaf : leaf.hex },
    })) continue;
    m.box(xx, y, z, .5, .22, .5, "#cfc3a6");
    m.crown(xx, y + .2, z, .32, .55, leaf);
  }
}
