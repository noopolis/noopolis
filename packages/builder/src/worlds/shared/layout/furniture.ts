// The small furniture every interior shares: chairs turned to face a way, stools, plants and rugs, in the interior's
// metres with the floor's top at FLOOR. A heading is the way a seat faces: +z (toward the door side) is π / 2.
import type { MeshSink } from "./city-solids.ts";
import { deskHeading, patternedRug, pottedPlant, seatBoxes } from "./furniture-detail.ts";
import { kitAt, kitChair, kitDesk } from "./kit-furnish.ts";

export { deskHeading, seatBoxes };
export const FLOOR = .14;
export const chairTop = .65;

/** A potted plant; `y` lifts it onto a step or a sill, else it stands on the floor. */
export function plant(m: MeshSink, x: number, z: number, y = 0, size = 1): void {
  pottedPlant(m, x, z, y, size);
}
/** A rug with its border, pattern and fringes. */
export function rug(m: MeshSink, x: number, z: number, w: number, d: number, col: string): void {
  patternedRug(m, x, z, w, d, col);
}
export function chair(m: MeshSink, x: number, z: number, col: string, heading = deskHeading): void {
  if (kitChair(m, "office-chair", x, z, heading, chairTop, { fabric: col })) return;
  const box = seatBoxes(m, x, z, heading);
  box(x, 0.14, z, 0.44, 0.4, 0.47, "#8a7c67");
  box(x, 0.51, z, 0.65, chairTop - 0.51, 0.62, col);
  box(x, 0.62, z - 0.26, 0.65, 0.43, 0.11, col);
}
// A round stool, `top` high, its seat in `col`.
export function stool(m: MeshSink, x: number, z: number, top: number, col: string): void {
  if (kitAt(m, "stool", x, z, deskHeading, { scale: [1, (top - FLOOR) / .74, 1], colors: { cushion: col } })) return;
  m.box(x, FLOOR, z, .12, top - FLOOR - .06, .12, "#5d564d");
  m.box(x, top - .06, z, .4, .06, .4, col);
  m.oval(x, top + .002, z, .21, .21, col, 10);
}

// A desk and its chair, the chair toward -z (`toward` 1) or, turned round to face the back wall, toward +z (-1).
export function desk(m: MeshSink, x: number, z: number, school: boolean, child: boolean, toward: 1 | -1 = 1, chairId?: string): void {
  const w = school ? 1.08 : 1.61,
    top = school && child ? 0.82 : 0.91;
  if (!school && kitDesk(m, x, z, w, top + .13, toward, chairTop, chairId)) return;
  if (school && kitAt(m, "school-desk", x, z, -toward * deskHeading, { scale: [1, (top + .13 - FLOOR) / .75, 1] })) {
    kitChair(m, "dining-chair", x, z - toward * .73, toward * deskHeading, chairTop, { cushion: "#83a39a" });
    return;
  }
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
