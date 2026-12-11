// Placing things in a red-light window room (layout/city-map-window-rooms.ts) by its own frame: depth back from the
// glass, side along the wall, height in world units. Shared by the room's shell (red-room-boxes.ts) and its furniture
// (red-room-furniture.ts).
import type { WindowRoom } from "../layout/city-map-window-rooms.ts";
import type { BackdropSink, Point3, Rgb } from "./city-backdrop-sink.ts";

// How deep the room runs behind the glass and how far it reaches past the door's sides, in units.
export const ROOM_DEPTH = 0.9, ROOM_SPARE = 0.25, ROOM_CEILING = 0.3;

export type RoomPoint = (depth: number, side: number, y: number) => Point3;

/** The world point at `depth` behind the glass, `side` along the wall and height `y`. */
export const roomPoint = ({ x, z, nx, nz, ax, az }: WindowRoom): RoomPoint => (depth, side, y) =>
  [x - nx * depth + ax * side, y, z - nz * depth + az * side];

/** A quad drawn from both sides. */
export function twoSided(sink: BackdropSink, a: Point3, b: Point3, c: Point3, d: Point3, color: Rgb): void {
  sink.quad(a, b, c, d, color, 1);
  sink.quad(d, c, b, a, color, 1);
}

/** A box in the room's frame: depth and side spans and its height span, top and four sides. */
export function roomBox(sink: BackdropSink, q: RoomPoint, [d0, d1]: readonly [number, number], [s0, s1]: readonly [number, number],
  [y0, y1]: readonly [number, number], color: Rgb, side: Rgb = color): void {
  twoSided(sink, q(d0, s0, y1), q(d0, s1, y1), q(d1, s1, y1), q(d1, s0, y1), color);
  twoSided(sink, q(d0, s0, y0), q(d0, s1, y0), q(d0, s1, y1), q(d0, s0, y1), side);
  twoSided(sink, q(d1, s0, y0), q(d1, s1, y0), q(d1, s1, y1), q(d1, s0, y1), side);
  twoSided(sink, q(d0, s0, y0), q(d1, s0, y0), q(d1, s0, y1), q(d0, s0, y1), side);
  twoSided(sink, q(d0, s1, y0), q(d1, s1, y0), q(d1, s1, y1), q(d0, s1, y1), side);
}
