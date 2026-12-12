// What stands in an open red-light window room, drawn as near detail (city-detail.ts) only for the rooms in the tile
// being built: a stool, a mirror on one side wall, a small sink on the other, a curtain hung over the back wall, and
// neon tubes along the head of the door. Nothing names a city.
import { robotSeatHeight } from "../../../shared/layout/index.ts";
import type { CityMap, MapBox } from "../layout/city-map-data.ts";
import { windowRooms, type WindowRoom } from "../layout/city-map-window-rooms.ts";
import { WINDOW_FIGURE_SCALE } from "../layout/red-window-figures.ts";
import type { BackdropSink, Rgb } from "./city-backdrop-sink.ts";
import { ROOM_DEPTH, ROOM_SPARE, roomBox, roomPoint, twoSided } from "./red-room-frame.ts";

// The window figures' size (layout/red-window-figures.ts), so the stool meets the seated figure.
const FIGURE = WINDOW_FIGURE_SCALE, STOOL_INSET = 0.5;
// A door left ajar: the glass leaf swung out on its hinge at the +a side, its frame dark.
const LEAF: Rgb = [0.1, 0.08, 0.09], AJAR = 0.55;
const SEAT: Rgb = [0.12, 0.07, 0.08], CHROME: Rgb = [0.55, 0.52, 0.55], BASIN: Rgb = [0.86, 0.84, 0.82];
const MIRROR: Rgb = [0.95, 0.55, -3.6], FRAME: Rgb = [0.75, 0.6, 0.35], CURTAIN: Rgb = [0.55, 0.05, -3.07];
const TUBE: Rgb = [1, 0.32, -3.4], UV: Rgb = [0.52, 0.3, -3.98], JAMB: Rgb = [1, 0.62, -3.66], VELVET: Rgb = [0.42, 0.03, -3.05];

function furnish(sink: BackdropSink, room: WindowRoom): void {
  const q = roomPoint(room), { sill, head, half, pose } = room, w = half + ROOM_SPARE, back = ROOM_DEPTH - 0.02;
  // The stool: where she sits, or at the back by the mirror.
  const seat = sill + robotSeatHeight * FIGURE, [sd, ss] = pose === "stool" ? [STOOL_INSET, 0] : [back - 0.16, w - 0.2];
  roomBox(sink, q, [sd - 0.08, sd + 0.08], [ss - 0.08, ss + 0.08], [seat - 0.03, seat], SEAT);
  roomBox(sink, q, [sd - 0.015, sd + 0.015], [ss - 0.015, ss + 0.015], [sill, seat - 0.03], CHROME);
  // The mirror on the near side wall, in a gilt frame.
  const m0 = sill + 0.5, m1 = sill + 1.12, wall = -w + 0.01;
  roomBox(sink, q, [0.3, 0.62], [wall, wall + 0.02], [m0 - 0.03, m1 + 0.03], FRAME);
  twoSided(sink, q(0.32, wall + 0.025, m0), q(0.6, wall + 0.025, m0), q(0.6, wall + 0.025, m1), q(0.32, wall + 0.025, m1), MIRROR);
  // The small sink on the far side wall, near the back.
  roomBox(sink, q, [back - 0.3, back - 0.06], [w - 0.2, w - 0.01], [sill + 0.42, sill + 0.48], BASIN);
  roomBox(sink, q, [back - 0.2, back - 0.16], [w - 0.06, w - 0.01], [sill, sill + 0.42], CHROME);
  // The curtain over the back wall, in folds.
  const folds = 8;
  for (let i = 0; i < folds; i++) {
    const s0 = -w + (2 * w * i) / folds, s1 = -w + (2 * w * (i + 1)) / folds, depth = back - (i % 2 ? 0.02 : 0.06);
    const tone: Rgb = i % 2 ? CURTAIN : [CURTAIN[0] * 0.72, CURTAIN[1] * 0.72, CURTAIN[2]];
    twoSided(sink, q(depth, s0, sill), q(depth, s1, sill), q(depth, s1, head + 0.2), q(depth, s0, head + 0.2), tone);
  }
  // For a chat through the door, the leaf swung out over the step: its stiles and rails, the glass left clear.
  if (pose === "chat") {
    const hinge = (t: number, y: number) => q(-Math.sin(AJAR) * t * 2 * half, half - Math.cos(AJAR) * t * 2 * half, y);
    const bar = (t0: number, t1: number, y0: number, y1: number): void => {
      twoSided(sink, hinge(t0, y0), hinge(t1, y0), hinge(t1, y1), hinge(t0, y1), LEAF);
    };
    bar(0, 0.05, sill, head);
    bar(0.95, 1, sill, head);
    bar(0, 1, sill, sill + 0.1);
    bar(0, 1, head - 0.06, head);
  }
  // Heavy velvet drawn back at both sides of the glass, in folds.
  for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
    const s0 = side * (half - 0.11 + 0.035 * i), s1 = side * (half - 0.075 + 0.035 * i), depth = 0.1 + (i % 2) * 0.03;
    twoSided(sink, q(depth, s0, sill), q(depth, s1, sill), q(depth, s1, head), q(depth, s0, head), i % 2 ? VELVET : [VELVET[0] * 0.7, VELVET[1] * 0.7, VELVET[2]]);
  }
  // The black light: a violet tube across the top inside the glass and a white tube up one jamb.
  twoSided(sink, q(0.08, -half, head - 0.1), q(0.08, half, head - 0.1), q(0.08, half, head - 0.075), q(0.08, -half, head - 0.075), UV);
  twoSided(sink, q(0.06, half - 0.05, sill + 0.1), q(0.06, half - 0.025, sill + 0.1), q(0.06, half - 0.025, head - 0.12), q(0.06, half - 0.05, head - 0.12), JAMB);
  // Neon tubes along the head, just inside the glass.
  twoSided(sink, q(0.05, -half, head - 0.05), q(0.05, half, head - 0.05), q(0.05, half, head - 0.02), q(0.05, -half, head - 0.02), TUBE);
}

/** The furniture of every open window room standing in `square` (a detail tile's own square). */
export function drawRedRoomFurniture(sink: BackdropSink, map: CityMap, [l, r, n, f]: MapBox): void {
  for (const room of windowRooms(map)) if (!room.drawn && room.x >= l && room.x < r && room.z >= n && room.z < f) furnish(sink, room);
}
