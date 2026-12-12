// The shell of each red-light window room (layout/city-map-window-rooms.ts) in the house tiles: back wall, floor,
// ceiling and sides glowing red behind the door the facade shader opens, and, where the curtain is drawn, the curtain
// across the glass with a dim light behind it. The furniture is near detail (red-room-furniture.ts).
import type { WindowRoom } from "../layout/city-map-window-rooms.ts";
import type { BackdropSink, Rgb } from "./city-backdrop-sink.ts";
import { ROOM_CEILING, ROOM_DEPTH, ROOM_SPARE, roomPoint, twoSided } from "./red-room-frame.ts";

// Colours that glow in their own light by night (a blue of -3 - b, shader-chunks.ts).
const BACK: Rgb = [0.92, 0.1, -3.04], FLOOR: Rgb = [0.5, 0.06, -3.05], SIDE: Rgb = [0.62, 0.07, -3.06], CEILING: Rgb = [0.34, 0.04, -3.04];
const DIM: Rgb = [0.3, 0.04, -3.03];
const DRAWN: Rgb = [0.52, 0.06, -3.07];

/** The rooms of one building, set behind their doors so a figure stands inside the glass. */
export function layRedRooms(sink: BackdropSink, rooms: readonly WindowRoom[]): void {
  for (const room of rooms) {
    const q = roomPoint(room), { sill, head, half, drawn } = room, w = half + ROOM_SPARE, top = head + ROOM_CEILING, d = ROOM_DEPTH;
    sink.quad(q(d, -w, top), q(d, w, top), q(d, w, sill), q(d, -w, sill), drawn ? DIM : BACK, 1);
    sink.quad(q(0.02, -w, sill), q(d, -w, sill), q(d, w, sill), q(0.02, w, sill), drawn ? DIM : FLOOR, 1);
    sink.quad(q(0.02, w, top), q(d, w, top), q(d, -w, top), q(0.02, -w, top), drawn ? DIM : CEILING, 1);
    sink.quad(q(0.02, -w, top), q(d, -w, top), q(d, -w, sill), q(0.02, -w, sill), drawn ? DIM : SIDE, 1);
    sink.quad(q(0.02, w, sill), q(d, w, sill), q(d, w, top), q(0.02, w, top), drawn ? DIM : SIDE, 1);
    if (!drawn) continue;
    // The drawn curtain in folds just behind the glass, lit from behind.
    const folds = 6;
    for (let i = 0; i < folds; i++) {
      const s0 = -half + (2 * half * i) / folds, s1 = -half + (2 * half * (i + 1)) / folds, depth = i % 2 ? 0.07 : 0.1;
      const tone: Rgb = i % 2 ? DRAWN : [DRAWN[0] * 0.8, DRAWN[1] * 0.8, DRAWN[2]];
      twoSided(sink, q(depth, s0, sill), q(depth, s1, sill), q(depth, s1, head), q(depth, s0, head), tone);
    }
  }
}
