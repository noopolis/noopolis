// The small furniture every interior shares: chairs turned to face a way, stools, plants and rugs, in the interior's
// metres with the floor's top at FLOOR. A heading is the way a seat faces: +z (toward the door side) is π / 2.
import type { MeshSink } from "./city-solids.ts";
import { deskHeading, patternedRug, pottedPlant, seatBoxes } from "./furniture-detail.ts";
import { kitAt, kitChair, kitDesk, kitDeskChair } from "./kit-furnish.ts";
import { MODEL_PER_METRE as M } from "./vehicle-sizes.ts";

export { deskHeading, seatBoxes };
export const FLOOR = .14;
export const chairTop = .65;

/** Single source of dimensions for a furnished desk and its chair, in room units. */
export interface DeskSpec {
  readonly width: number;
  readonly depth: number;
  readonly top: number;
  readonly thickness: number;
  readonly deskTop: number;
  readonly seatTop: number;
  readonly chairOffset: number;
  readonly seatOffset: number;
  readonly chairScale: readonly [number, number, number];
  readonly monitorScale: number;
  readonly front: number;
}

/** Ergonomic metric dimensions for adult office desks (0.75 m desk, 0.48 m chair) and legacy school desk dimensions. */
export function deskSpec(school: boolean, child: boolean): DeskSpec {
  if (school) {
    const top = child ? .82 : .91, thickness = .13;
    return {
      width: 1.08, depth: .83, top, thickness, deskTop: top + thickness, seatTop: chairTop,
      chairOffset: .73, seatOffset: .74, chairScale: [1, (chairTop - FLOOR) / .5, 1], monitorScale: 1, front: .25,
    };
  }
  const thickness = .13 * M, deskTop = FLOOR + .75 * M, seatTop = FLOOR + .48 * M;
  return {
    width: 1.6 * M, depth: .8 * M, top: deskTop - thickness, thickness, deskTop, seatTop,
    chairOffset: .73 * M, seatOffset: .74 * M, chairScale: [M, (.48 / .5) * M, M], monitorScale: M, front: .25 * M,
  };
}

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
  const spec = deskSpec(school, child);
  if (!school && kitDesk(m, x, z, spec.width, spec.deskTop, toward, spec.seatTop, chairId, spec.depth, spec.chairOffset, spec.chairScale, spec.monitorScale)) return;
  if (school && kitAt(m, "school-desk", x, z, -toward * deskHeading, { scale: [1, (spec.deskTop - FLOOR) / .75, 1] })) {
    kitChair(m, "dining-chair", x, z - toward * spec.chairOffset, toward * deskHeading, spec.seatTop, { cushion: "#83a39a" });
    return;
  }
  const s = school ? 1 : M;
  for (const side of [-1, 1]) m.box(x + side * (spec.width / 2 - 0.13 * s), FLOOR, z, 0.12 * s, spec.top - FLOOR, 0.67 * s, "#847b69");
  m.box(x, spec.top, z, spec.width, spec.thickness, spec.depth, school ? "#d1ae7c" : "#d4b38b");
  if (school) {
    const writing = z - toward * (child ? 0.21 : 0.08);
    m.box(x - toward * 0.11, spec.deskTop + 0.005, writing, 0.44, 0.046, 0.34, "#a8bdad");
    m.box(x + toward * 0.25, spec.deskTop + 0.01, writing + toward * 0.08, 0.24, 0.03, 0.14, "#e3d4a8");
  } else {
    // The screen faces the seated robot across the keyboard.
    m.box(x, spec.deskTop + 0.01 * s, z + toward * 0.2 * s, 0.13 * s, 0.31 * s, 0.13 * s, "#697572");
    m.box(x, spec.deskTop + 0.28 * s, z + toward * 0.2 * s, 0.92 * s, 0.55 * s, 0.1 * s, "#56696b");
    m.box(x, spec.deskTop + 0.325 * s, z + toward * 0.139 * s, 0.8 * s, 0.43 * s, 0.03 * s, "#9ec6bd");
    m.box(x, spec.deskTop + 0.007 * s, z - toward * 0.14 * s, 0.62 * s, 0.033 * s, 0.21 * s, "#738683");
  }
  if (school) chair(m, x, z - toward * spec.chairOffset, "#83a39a", toward * deskHeading);
  else {
    const cx = x, cz = z - toward * spec.chairOffset;
    if (kitDeskChair(m, cx, cz, toward, spec.chairScale, chairId)) return;
    const box = seatBoxes(m, cx, cz, toward * deskHeading);
    box(cx, FLOOR, cz, 0.44 * M, spec.seatTop - FLOOR - 0.10 * M, 0.47 * M, "#8a7c67");
    box(cx, spec.seatTop - 0.10 * M, cz, 0.65 * M, 0.10 * M, 0.62 * M, "#7f9b96");
    box(cx, spec.seatTop - 0.02 * M, cz - 0.26 * M, 0.65 * M, 0.43 * M, 0.11 * M, "#7f9b96");
  }
}
