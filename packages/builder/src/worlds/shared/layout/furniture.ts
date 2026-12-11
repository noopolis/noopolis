// The small furniture every interior shares: chairs turned to face a way, stools, plants and rugs, in the interior's
// metres with the floor's top at FLOOR. A heading is the way a seat faces: +z (toward the door side) is π / 2.
import { anchorsOnly } from "./city-solids.ts";
import type { MeshSink } from "./city-solids.ts";

export const FLOOR = .14;
export const deskHeading = Math.PI / 2;
export const chairTop = .65;

type Box = MeshSink["box"];
// The boxes of a seat turned from facing +z to `heading` about (x, z).
export function seatBoxes(m: MeshSink, x: number, z: number, heading: number): Box {
  if (heading === deskHeading || m === anchorsOnly) return m.box;
  const yaw = heading - deskHeading, c = Math.cos(yaw), s = Math.sin(yaw);
  return (px, y, pz, w, h, d, color): void => m.box(
    x + c * (px - x) - s * (pz - z), y, z + s * (px - x) + c * (pz - z), w, h, d, color, yaw,
  );
}
export function plant(m: MeshSink, x: number, z: number, y = 0, size = 1): void {
  m.box(x, y, z, 0.43 * size, 0.42 * size, 0.43 * size, "#c48c6e");
  m.crown(x, y + 0.34 * size, z, 0.39 * size, 0.7 * size, "#74a080");
}
export function rug(m: MeshSink, x: number, z: number, w: number, d: number, col: string): void {
  m.ground(x, z, w, d, 0.145, col);
  m.ground(x, z, w - 0.16, d - 0.16, 0.151, "#ead5ab");
  m.ground(x, z, w - 0.25, d - 0.25, 0.16, col);
}
export function chair(m: MeshSink, x: number, z: number, col: string, heading = deskHeading): void {
  const box = seatBoxes(m, x, z, heading);
  box(x, 0.14, z, 0.44, 0.4, 0.47, "#8a7c67");
  box(x, 0.51, z, 0.65, chairTop - 0.51, 0.62, col);
  box(x, 0.62, z - 0.26, 0.65, 0.43, 0.11, col);
}
// A round stool, `top` high, its seat in `col`.
export function stool(m: MeshSink, x: number, z: number, top: number, col: string): void {
  m.box(x, FLOOR, z, .12, top - FLOOR - .06, .12, "#5d564d");
  m.box(x, top - .06, z, .4, .06, .4, col);
  m.oval(x, top + .002, z, .21, .21, col, 10);
}
