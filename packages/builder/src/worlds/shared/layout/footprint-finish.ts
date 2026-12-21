// What a footprint floor wears besides its rooms' furniture: a chequered stone hall on the ground floor, boarded halls
// above and wide plank floors where the skin's finish asks for them, sliding doors between rooms en suite and, in an attic, the hatch and the hoist beam at
// the street gable. Plan coordinates about the frame's origin, heights above the floor; looks only, but for the opening
// en suite, which is a gap in a partition.
import type { MeshSink } from "./city-solids.ts";
import { inFootprint, lineInside } from "./footprint-geometry.ts";
import type { Rect } from "./footprint-geometry.ts";
import { partsIn } from "./footprint-parts.ts";
import type { FloorWalls } from "./footprint-walls.ts";
import type { InteriorFinish, PlanRoom } from "./interior-types.ts";
import type { PlaceFrame } from "./place-frame.ts";
import { tint } from "./furniture-detail.ts";

// Room types laid in planks, and those laid in tiles (as are the rooms asking for a kitchen's set).
const PLANKED = new Set(["living", "apartment", "bedroom", "attic"]), TILED = new Set(["kitchen", "bath", "wc"]);
const KITCHENS = new Set(["diner", "galley", "souterrain"]);
const TILE = .5, PLANK = .42, BOARD = 1.25, FLOOR_TILE = .33, SEAM = .025, LEAF = "#6f4b33", HATCH = "#2f4a3a";

/** The hall paved as a chequerboard of the finish's two stones, square by square inside the footprint. */
export function chequerHall(m: MeshSink, frame: PlaceFrame, [light, dark]: readonly [string, string], y: number): void {
  const { layout } = frame, k = layout.scale, size = TILE * k, [z0, z1] = layout.hall, [x0, x1] = layout.hallRun;
  if (!(size > 0)) return;
  const rows = Math.max(1, Math.round((z1 - z0) / size)), dz = (z1 - z0) / rows;
  for (let i = 0; x0 + i * size < x1 - 1e-6; i++) for (let j = 0; j < rows; j++) {
    const a = x0 + i * size, b = Math.min(x1, a + size), c = z0 + j * dz, d = c + dz;
    if (!inFootprint([(a + b) / 2, (c + d) / 2], frame.rings)) continue;
    m.face([[a, y, c], [b, y, c], [b, y, d], [a, y, d]], (i + j) % 2 ? dark : light);
  }
}

/** A room's floor up close: wide planks for a planked room, their seams along the plan's length, the boards' ends
 * staggered row by row and every other board a shade apart; tiles and their grout for a kitchen, bath or WC. */
export function plankSeams(m: MeshSink, room: PlanRoom, rect: Rect, k: number, y: number, finish: InteriorFinish | undefined): void {
  const type = room.type ?? "", floor = finish?.floors?.[type];
  if (TILED.has(type) || KITCHENS.has(room.set ?? "")) { grout(m, rect, k, y, floor ? tint(floor, .82) : "#b9b2a4"); return; }
  if (!finish?.planks || !PLANKED.has(type)) return;
  if (floor) boards(m, rect, k, y - .001 * k, tint(floor, .92));
  seams(m, rect, k, y, finish.planks);
  ends(m, rect, k, y, finish.planks);
}

// Every other row of boards a shade darker, as real planks never match.
function boards(m: MeshSink, [l, r, n, f]: Rect, k: number, y: number, shade: string): void {
  const step = PLANK * k;
  if (!(step > 0)) return;
  for (let z = n + step, row = 1; z < f - 1e-6; z += step, row++)
    if (row % 2) m.face([[l, y, z], [r, y, z], [r, y, Math.min(f, z + step)], [l, y, Math.min(f, z + step)]], shade);
}

// The boards' butt ends, staggered row by row.
function ends(m: MeshSink, [l, r, n, f]: Rect, k: number, y: number, seam: string): void {
  const step = PLANK * k, length = BOARD * k, half = SEAM * k / 2;
  if (!(step > 0 && length > 0)) return;
  for (let z = n, row = 0; z < f - step / 2; z += step, row++) {
    const z1 = Math.min(f, z + step);
    for (let x = l + length * ((row * .38) % 1); x < r - .05 * k; x += length)
      if (x > l + .05 * k) m.face([[x - half, y, z], [x + half, y, z], [x + half, y, z1], [x - half, y, z1]], seam);
  }
}

// Floor tiles' grout lines both ways across a room.
function grout(m: MeshSink, [l, r, n, f]: Rect, k: number, y: number, line: string): void {
  const step = FLOOR_TILE * k, half = .008 * k;
  if (!(step > 0)) return;
  for (let x = l + step; x < r - step / 3; x += step) m.face([[x - half, y, n], [x + half, y, n], [x + half, y, f], [x - half, y, f]], line);
  for (let z = n + step; z < f - step / 3; z += step) m.face([[l, y, z - half], [r, y, z - half], [r, y, z + half], [l, y, z + half]], line);
}

/** The hall of an upper floor in boards: its floor and their seams, inside the footprint. */
export function boardedHall(m: MeshSink, frame: PlaceFrame, y: number, finish: InteriorFinish): void {
  const { layout } = frame, k = layout.scale, [x0, x1] = layout.hallRun, [z0, z1] = layout.hall, wood = finish.floors?.["hall"];
  if (!wood || !finish.planks) return;
  for (const part of partsIn(frame, [x0, x1, z0, z1])) m.face(part.map(([x, z]): [number, number, number] => [x, y, z]), wood);
  seams(m, [x0, x1, z0, z1], k, y + .002 * k, finish.planks, frame);
}

function seams(m: MeshSink, [l, r, n, f]: Rect, k: number, y: number, seam: string, frame?: PlaceFrame): void {
  const step = PLANK * k, half = SEAM * k / 2;
  if (!(step > 0)) return;
  for (let z = n + step; z < f - step / 2; z += step) {
    // Along a hall, only its runs inside the footprint.
    const runs = frame ? lineInside(frame.rings[0] ?? [], 1, z).map(([a, b]): [number, number] => [Math.max(a, l), Math.min(b, r)]) : [[l, r]];
    for (const [a, b] of runs) if (b! > a!) m.face([[a!, y, z - half], [b!, y, z - half], [b!, y, z + half], [a!, y, z + half]], seam);
  }
}

// The parts of a room piece the opening en suite needs: its cell and which side its hall lies on.
interface SuitePiece { room: PlanRoom; strip: Rect; rect: Rect; door: 1 | -1; tier: number }

/** The wide openings between rooms en suite: each room that opens onto its neighbour toward the street (the next
 * lower x on the same side of the hall) gets a gap in the wall between them, clear of any closet in its corner, with
 * the sliding doors pushed half into the wall either side. */
export function suiteDoors(m: MeshSink, walls: FloorWalls, pieces: readonly SuitePiece[], k: number, height: number): void {
  for (const piece of pieces) {
    if (!piece.room.suite || piece.tier) continue;
    const x = piece.strip[0], beside = pieces.find((other) => other !== piece && !other.room.closet && other.door === piece.door
      && !other.tier && Math.abs(other.strip[1] - x) < 1e-6);
    if (!beside) continue;
    // The opening spans the depth both rooms share, past a closet carved from either corner.
    let near = Math.max(piece.rect[2], beside.rect[2]), far = Math.min(piece.rect[3], beside.rect[3]);
    for (const closet of pieces) {
      if (!closet.room.closet || closet.door !== piece.door || closet.strip[0] > x + 1e-6 || closet.strip[1] < x - 1e-6) continue;
      if (piece.door > 0) far = Math.min(far, closet.strip[2]);
      else near = Math.max(near, closet.strip[3]);
    }
    const half = Math.min(1.1 * k, (far - near) / 2 - .25 * k);
    if (half < .4 * k) continue;
    const mid = (near + far) / 2, leaf = half * .55;
    walls.gap(0, x, mid, half);
    for (const side of [-1, 1]) m.box(x, .14 * k, mid + side * (half - leaf / 2 + .08 * k), .045, height - .14 * k, leaf, LEAF);
  }
}

/** The attic's hoist: the beam out through the street gable over the hatch doors in it, at the hall's front end. */
export function hoist(m: MeshSink, frame: PlaceFrame, k: number, height: number, finish: InteriorFinish | undefined): void {
  // The plan's origin is the middle of the footprint's box, the street gable its -x end.
  const span = lineInside(frame.rings[0] ?? [], 1, 0)[0];
  if (!span) return;
  const front = span[0], beam = finish?.beams ?? "#5a4030", y = Math.max(.6 * k, height - .32 * k);
  m.box(front + .32 * k, y, 0, 1.3 * k, .16 * k, .16 * k, beam);
  m.box(front + .03, .2 * k, 0, .05, Math.min(y - .25 * k, 1.1 * k), .9 * k, HATCH);
}
