// The shell of each red-light window room (layout/city-map-window-rooms.ts) in the house tiles: back wall, floor,
// ceiling and sides glowing red behind the door the facade shader opens, and, where the curtain is drawn, the curtain
// across the glass with a dim light behind it. The furniture is near detail (red-room-furniture.ts).
import type { WindowRoom } from "../layout/city-map-window-rooms.ts";
import type { BackdropSink, Point3, Rgb } from "./city-backdrop-sink.ts";
import { ROOM_CEILING, ROOM_DEPTH, ROOM_SPARE, roomPoint, twoSided } from "./red-room-frame.ts";

// Colours that glow in their own light by night (a blue of -3 - b, shader-chunks.ts). The tubes at the head light the
// room from above: a deep red that is brightest under the ceiling and falls off toward the floor, darkest at the foot.
const UPPER: Rgb = [0.46, 0.11, -3.14], LOWER: Rgb = [0.2, 0.035, -3.05];
const FLOOR: Rgb = [0.17, 0.03, -3.04], CEILING: Rgb = [0.56, 0.15, -3.17];
const DIM: Rgb = [0.22, 0.04, -3.04];
const DRAWN: Rgb = [0.4, 0.07, -3.08];

// A wall from its top edge (a, b) down to its foot (c, d), its colour running from `upper` to `lower`.
function fading(sink: BackdropSink, [a, b, c, d]: readonly [Point3, Point3, Point3, Point3], upper: Rgb, lower: Rgb): void {
  for (const [p, color] of [[a, upper], [b, upper], [c, lower], [a, upper], [c, lower], [d, lower]] as const) sink.vertex(p[0], p[1], p[2], color, 1);
}

/** The rooms of one building, set behind their doors so a figure stands inside the glass. */
export function layRedRooms(sink: BackdropSink, rooms: readonly WindowRoom[]): void {
  for (const room of rooms) {
    const q = roomPoint(room), { sill, head, half, drawn } = room, w = half + ROOM_SPARE, top = head + ROOM_CEILING, d = ROOM_DEPTH;
    const [upper, lower] = drawn ? [DIM, DIM] : [UPPER, LOWER];
    fading(sink, [q(d, -w, top), q(d, w, top), q(d, w, sill), q(d, -w, sill)], upper, lower);
    fading(sink, [q(0.02, -w, top), q(d, -w, top), q(d, -w, sill), q(0.02, -w, sill)], upper, lower);
    fading(sink, [q(d, w, top), q(0.02, w, top), q(0.02, w, sill), q(d, w, sill)], upper, lower);
    sink.quad(q(0.02, -w, sill), q(d, -w, sill), q(d, w, sill), q(0.02, w, sill), drawn ? DIM : FLOOR, 1);
    sink.quad(q(0.02, w, top), q(d, w, top), q(d, -w, top), q(0.02, -w, top), drawn ? DIM : CEILING, 1);
    if (!drawn) continue;
    // The drawn curtain in folds just behind the glass, lit from behind.
    const folds = 6;
    for (let i = 0; i < folds; i++) {
      const s0 = -half + (2 * half * i) / folds, s1 = -half + (2 * half * (i + 1)) / folds, depth = i % 2 ? 0.07 : 0.1;
      const tone: Rgb = i % 2 ? DRAWN : [DRAWN[0] * 0.9, DRAWN[1] * 0.9, DRAWN[2]];
      twoSided(sink, q(depth, s0, sill), q(depth, s1, sill), q(depth, s1, head), q(depth, s0, head), tone);
    }
  }
}
