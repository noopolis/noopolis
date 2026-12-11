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

// A desk and its chair, the chair toward -z (`toward` 1) or, turned round to face the back wall, toward +z (-1).
export function desk(m: MeshSink, x: number, z: number, school: boolean, child: boolean, toward: 1 | -1 = 1): void {
  const w = school ? 1.08 : 1.61,
    top = school && child ? 0.82 : 0.91;
  for (const side of [-1, 1]) m.box(x + side * (w / 2 - 0.13), 0.14, z, 0.12, top - 0.14, 0.67, "#847b69");
  m.box(x, top, z, w, 0.13, 0.83, school ? "#d1ae7c" : "#d4b38b");
  if (school) {
    const writing = z - toward * (child ? 0.21 : 0.08);
    m.box(x - toward * 0.11, top + 0.135, writing, 0.44, 0.046, 0.34, "#a8bdad");
    m.box(x + toward * 0.25, top + 0.14, writing + toward * 0.08, 0.24, 0.03, 0.14, "#e3d4a8");
  } else {
    // The screen faces the seated robot across the keyboard.
    m.box(x, 1.05, z + toward * 0.2, 0.13, 0.31, 0.13, "#697572");
    m.box(x, 1.32, z + toward * 0.2, 0.92, 0.55, 0.1, "#56696b");
    m.box(x, 1.365, z + toward * 0.139, 0.8, 0.43, 0.03, "#9ec6bd");
    m.box(x, 1.047, z - toward * 0.14, 0.62, 0.033, 0.21, "#738683");
  }
  chair(m, x, z - toward * 0.73, school ? "#83a39a" : "#7f9b96", toward * deskHeading);
}
