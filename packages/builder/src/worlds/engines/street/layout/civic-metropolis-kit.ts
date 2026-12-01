// The dense modern city's civic palette and its larger parts: glass towers, podiums, forecourts, crowns and signs.
import { illuminated } from "../../../shared/layout/city-solids.ts";
import type { CitySolids, Material } from "../../../shared/layout/city-solids.ts";
import type { CivicLot } from "./civic-parts.ts";
import type { Point3 } from "./street-path-types.ts";

export const glass = "#95c1cf", greenGlass = "#aacea9", stone = "#b9cdc3", sand = "#edc996", dark = "#3e5d6c";
export const pave = "#d8d1b9", white = "#e9ece4", leaf = "#68947c";
export const storey = 1.5;
const TAU = Math.PI * 2;

/** The street face of a block of the given depth centred on the lot, and how many floors to draw. */
export const faceOf = (lot: CivicLot, depth: number, z = lot.z): number => z + lot.front * depth / 2;
export const floorsOf = (lot: CivicLot, least = 3, most = 9): number => Math.max(least, Math.min(most, lot.floors + 2));

/** Paving under the whole lot, a shade lighter toward the street. */
export function forecourt(m: CitySolids, lot: CivicLot, color: Material = pave): void {
  m.ground(lot.x, lot.z, lot.width - .1, lot.depth - .1, lot.y + .035, color);
  m.ground(lot.x, lot.z + lot.front * lot.depth * .38, lot.width * .5, lot.depth * .2, lot.y + .042, "#e4dcc4");
}

/** A tower of glass bands between floor slabs on all four sides. Returns its roof height. */
export function glassTower(m: CitySolids, x: number, y: number, z: number, w: number, d: number, floors: number,
  frame: Material, pane: string, seed: number, story = storey): number {
  m.box(x, y, z, w, floors * story, d, frame);
  for (let f = 0; f < floors; f++) {
    const yy = y + f * story;
    for (const side of [-1, 1]) {
      m.box(x, yy + .32, z + side * (d / 2 + .03), w - .32, story - .55, .06, illuminated(pane, (f + seed + side) % 4 === 0));
      m.box(x + side * (w / 2 + .03), yy + .32, z, .06, story - .55, d - .32, illuminated(pane, (f + seed) % 5 === 1));
    }
    m.box(x, yy, z, w + .12, .12, d + .12, frame);
  }
  const top = y + floors * story;
  m.box(x, top, z, w + .2, .22, d + .2, frame);
  return top + .22;
}

/** Vertical piers down a street face, so a slab reads as a tower rather than a box. */
export function piers(m: CitySolids, x: number, y: number, faceZ: number, front: number, span: number, h: number, count: number,
  color: Material): void {
  for (let i = 0; i < count; i++) m.box(x - span / 2 + span * i / (count - 1), y, faceZ + front * .06, .18, h, .14, color);
}

/** A flat disc standing in the street face: a clock, a rose window or a round sign. */
export function disc(m: CitySolids, x: number, y: number, faceZ: number, r: number, color: Material, sides = 12): void {
  m.face(Array.from({ length: sides }, (_, i): Point3 => [x + r * Math.cos(i * TAU / sides), y + r * Math.sin(i * TAU / sides), faceZ]), color);
}

/** A square pyramid: a spire, a crown or a hipped cap. */
export function pyramid(m: CitySolids, x: number, y: number, z: number, w: number, d: number, h: number, color: Material): void {
  const c: Point3[] = [[x - w / 2, y, z - d / 2], [x + w / 2, y, z - d / 2], [x + w / 2, y, z + d / 2], [x - w / 2, y, z + d / 2]];
  const apex: Point3 = [x, y + h, z];
  for (let i = 0; i < 4; i++) m.face([c[i] ?? apex, c[(i + 1) % 4] ?? apex, apex], color, .72 + i * .08);
}

/** A tree in a square planter. */
export function plantedTree(m: CitySolids, x: number, y: number, z: number, size = 1): void {
  m.box(x, y, z, .62 * size, .3, .62 * size, "#cfc3a6");
  m.box(x, y + .3, z, .14, .7 * size, .14, "#8f7759");
  m.crown(x, y + .75 * size, z, .55 * size, 1.25 * size, leaf);
}

/** A glazed entrance with a canopy, centred on a street face. */
export function entrance(m: CitySolids, x: number, y: number, faceZ: number, front: number, w: number, h: number,
  canopy: Material = dark): void {
  m.box(x, y, faceZ + front * .04, w, h, .1, "#436e74");
  m.box(x, y + .06, faceZ + front * .1, w - .2, h - .14, .03, illuminated("#a9cfd4"));
  m.box(x, y + h + .05, faceZ + front * .45, w + .8, .14, .9, canopy);
}

/** A flagpole with a pennant. */
export function pole(m: CitySolids, x: number, y: number, z: number, h: number, cloth: Material): void {
  m.box(x, y, z, .08, h, .08, "#d6d6ca");
  m.box(x + .34, y + h - .55, z, .62, .4, .03, cloth);
}

/** A bench seat. */
export function seat(m: CitySolids, x: number, y: number, z: number, yaw = 0): void {
  m.box(x, y, z, 1.1, .32, .36, "#a58260", yaw);
}
