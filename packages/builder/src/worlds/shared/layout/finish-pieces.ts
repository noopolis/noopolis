// What stands on the party wall of a front room when a typology's finish names it in place of the marble mantel
// (InteriorFinish `stove`, `wallUnit`): the tall glazed tiled stove (Kachelofen) of a Berlin Altbau, the veneered wall
// unit (Schrankwand) of a Plattenbau with its glass cabinet and television. Interior metres, the piece's back against
// the wall at `back`, facing +z.
import type { MeshSink } from "./city-solids.ts";
import type { InteriorFinish } from "./interior-types.ts";

const FLOOR = .14;

/** The piece a finish stands on the party wall, its footprint (`w` along the wall, `d` out from it), or undefined for
 *  the mantel. `room` is the room's width. */
export function hearthPiece(finish: InteriorFinish | undefined, room: number):
  { w: number; d: number; draw: (m: MeshSink, x: number, back: number) => void } | undefined {
  if (finish?.stove) {
    const tiles = finish.stove;
    return { w: .9, d: .62, draw: (m, x, back) => tiledStove(m, x, back, tiles) };
  }
  if (finish?.wallUnit) {
    const veneer = finish.wallUnit, length = Math.max(1.6, Math.min(2.8, room - 1.6));
    return { w: length, d: .48, draw: (m, x, back) => wallUnit(m, x, back, length, veneer) };
  }
  return undefined;
}

// A Kachelofen 2.3 m tall: a plinth, the glazed tile body in courses with its brass door, a moulded cornice and crown.
function tiledStove(m: MeshSink, x: number, back: number, tiles: string): void {
  const w = .9, d = .62, z = back + d / 2 + .02;
  m.box(x, FLOOR, z, w + .06, .16, d + .06, "#5b4a3e");
  for (let k = 0; k < 6; k++) m.box(x, FLOOR + .16 + k * .28, z, w - (k % 2) * .02, .27, d - (k % 2) * .02, tiles);
  m.box(x, FLOOR + .38, z + d / 2 + .005, .3, .26, .02, "#b08d4a");
  m.box(x, FLOOR + 1.84, z, w + .1, .1, d + .1, tiles);
  m.box(x, FLOOR + 1.94, z, w - .04, .26, d - .04, tiles);
  m.box(x, FLOOR + 2.2, z, w + .06, .08, d + .06, "#e8e2d2");
}

// A Schrankwand 1.9 m tall: closed cupboards at its ends, a glass cabinet with a shelf of glasses, an open niche with
// the television, and drawers below; dark veneer with a pale edge.
function wallUnit(m: MeshSink, x: number, back: number, length: number, veneer: string): void {
  const d = .46, z = back + d / 2 + .02, face = z + d / 2, third = length / 3;
  m.box(x, FLOOR, z, length, 1.9, d, veneer);
  m.box(x, FLOOR + 1.9, z, length + .02, .03, d + .02, "#cbb79a");
  m.box(x - third / 2, FLOOR + 1.05, face + .006, third * .9, .7, .012, "#a8c3c6");
  for (const k of [-1, 0, 1]) m.box(x - third / 2 + k * third * .3, FLOOR + 1.12, face - .08, .06, .14, .06, "#dfe8ea");
  m.box(x + third / 2, FLOOR + .78, face - .12, third * .9, .55, .26, "#2a2521");
  m.box(x + third / 2, FLOOR + .82, face - .14, third * .55, .42, .2, "#1d2124");
  for (const y of [.25, .5]) m.box(x, FLOOR + y, face + .006, length * .96, .015, .012, "#cbb79a");
}
