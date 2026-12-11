// The pieces a city's typology finish stands in a flat's living room (InteriorFinish `stove`, `wallUnit`): a tall
// tiled stove (Kachelofen) in the far front corner of a Berlin Altbau room, a veneered wall unit (Schrankwand) with
// its glass cabinet and set along the left wall of a Plattenbau room. Interior metres about the room's centre, the
// back wall at `back`, the door side toward +z; the stove stands in the corner away from the door, and each only
// where the room is deep enough to keep it clear of the sofa and the seats.
import type { MeshSink } from "./city-solids.ts";
import type { InteriorFinish } from "./interior-types.ts";
import type { RoomWalk } from "./plan-standing.ts";

const FLOOR = .14;

export interface FinishArea { m: MeshSink; w: number; back: number; front: number }

/** Where a finish's living-room pieces stand: their side (+1 right, -1 left) and floor rectangles [l, r, n, f]. */
export function finishPieceBlocks({ w, back, front }: Omit<FinishArea, "m">, finish: InteriorFinish | undefined,
  walk?: RoomWalk): { stove?: [number, number, number, number]; wallUnit?: [number, number, number, number] } {
  const side = walk && walk.door[0] > 0 ? -1 : 1, deep = front - back, edge = side * w / 2;
  const out: ReturnType<typeof finishPieceBlocks> = {};
  if (finish?.stove && deep >= 3.1 && w >= 2.8) {
    const z = front - .5;
    out.stove = side > 0 ? [edge - .66, edge - .04, z - .45, z + .45] : [edge + .04, edge + .66, z - .45, z + .45];
  }
  if (finish?.wallUnit && deep >= 3 && w >= 3) {
    // On the left wall: the right one keeps the armchair of a small sitting room.
    const length = Math.min(2.6, deep - 1.4), z = back + 1.2 + length / 2, x = -w / 2;
    out.wallUnit = [x + .04, x + .52, z - length / 2, z + length / 2];
  }
  return out;
}

/** Stands a finish's pieces in a living room. */
export function finishPieces(area: FinishArea, finish: InteriorFinish | undefined, walk?: RoomWalk): void {
  const { stove, wallUnit } = finishPieceBlocks(area, finish, walk);
  if (stove && finish?.stove) tiledStove(area.m, stove, finish.stove);
  if (wallUnit && finish?.wallUnit) wallUnitPiece(area.m, wallUnit, finish.wallUnit);
}

// A Kachelofen 2.3 m tall: a plinth, the glazed tile body in courses with its brass door, a moulded cornice and crown.
function tiledStove(m: MeshSink, [l, r, n, f]: readonly number[], tiles: string): void {
  const x = (l! + r!) / 2, z = (n! + f!) / 2, w = r! - l!, d = f! - n!, inward = x > 0 ? -1 : 1;
  m.box(x, FLOOR, z, w + .06, .16, d + .06, "#5b4a3e");
  for (let k = 0; k < 6; k++) m.box(x, FLOOR + .16 + k * .28, z, w - (k % 2) * .02, .27, d - (k % 2) * .02, tiles);
  m.box(x + inward * (w / 2 + .005), FLOOR + .38, z, .02, .26, .3, "#b08d4a");
  m.box(x, FLOOR + 1.84, z, w + .1, .1, d + .1, tiles);
  m.box(x, FLOOR + 1.94, z, w - .04, .26, d - .04, tiles);
  m.box(x, FLOOR + 2.2, z, w + .06, .08, d + .06, "#e8e2d2");
}

// A Schrankwand 1.9 m tall: closed cupboards at its ends, a glass cabinet with its shelf of glasses, an open niche
// with the television, and drawers below; dark veneer with a pale edge.
function wallUnitPiece(m: MeshSink, [l, r, n, f]: readonly number[], veneer: string): void {
  const x = (l! + r!) / 2, z = (n! + f!) / 2, depth = r! - l!, length = f! - n!, inward = x > 0 ? -1 : 1, faceX = x + inward * depth / 2;
  m.box(x, FLOOR, z, depth, 1.9, length, veneer);
  m.box(x, FLOOR + 1.9, z, depth + .02, .03, length + .02, "#cbb79a");
  const third = length / 3;
  // The glass cabinet over the drawers in the middle, the niche with the set beside it.
  m.box(faceX + inward * .006, FLOOR + 1.05, z - third / 2, .012, .7, third * .9, "#a8c3c6");
  for (const k of [0, 1, 2]) m.box(faceX - inward * .08, FLOOR + 1.12, z - third / 2 - third * .3 + k * third * .3, .06, .14, .06, "#dfe8ea");
  m.box(faceX - inward * .12, FLOOR + .78, z + third / 2, .26, .55, third * .9, "#2a2521");
  m.box(faceX - inward * .14, FLOOR + .82, z + third / 2, .2, .42, third * .55, "#1d2124");
  for (const y of [.25, .5]) m.box(faceX + inward * .006, FLOOR + y, z, .012, .015, length * .96, "#cbb79a");
}
