// A closet on a footprint floor: a WC or a shower room carved from the hall-side corner of a room's cell, at the cell's
// end toward the street door, with a door of its own onto the hall, as the WC off the hall of a canal house. The room
// keeps the rest of its cell, walls and all; its furniture keeps clear of the closet. Pure geometry in the plan frame.
import { rectInside } from "./footprint-geometry.ts";
import type { Point2, Rect } from "./footprint-geometry.ts";
import { partsIn } from "./footprint-parts.ts";
import type { PlanRoom } from "./interior-types.ts";
import type { PlaceFrame } from "./place-frame.ts";

// What a closet and its host share with a room's piece of the footprint (footprint-cells.ts RoomPiece).
export interface ClosetCell {
  strip: Rect;
  piece: Point2[][];
  rect: Rect;
  door: 1 | -1;
  doorX: number;
  doorZ: number;
  lane?: [number, number] | undefined;
  side: boolean;
  tier: number;
}

// Width along the hall and depth from it, in interior metres: a WC just wide enough to sit in, a shower room a
// little larger.
const SIZES: Readonly<Record<string, readonly [number, number]>> = { wc: [1.05, 1.55], bath: [1.75, 1.95] };
export const closetSize = (room: PlanRoom): readonly [number, number] => SIZES[room.type ?? ""] ?? [1.05, 1.55];

// How much of the host must stay: a room wide enough to furnish and deep enough to walk past the closet.
const HOST_WIDTH = 2, HOST_DEPTH = 1, DOOR = .7;

/** The closet `room` carved from `host`, a cell opening on the hall, at the host's end toward the street (or its far
 * end, `far`), and what the host keeps; undefined where it does not fit or either door would not open between
 * `doors` on the hall. */
export function carveCloset<C extends ClosetCell>(frame: PlaceFrame, host: C, room: PlanRoom, [doorLo, doorHi]: readonly [number, number], far = false):
  { closet: ClosetCell; host: C } | undefined {
  if (host.tier || host.lane) return undefined;
  const k = frame.layout.scale, [width, depth] = closetSize(room), [s0, s1, z0, z1] = host.strip, [l, r, n, f] = host.rect;
  const edge = host.doorZ, inward = -host.door, x0 = far ? Math.min(s1, r) - width * k : Math.max(s0, l), x1 = x0 + width * k;
  const deep = edge + inward * depth * k, strip: Rect = [x0, x1, Math.min(edge, deep), Math.max(edge, deep)], doorX = (x0 + x1) / 2;
  // What the host keeps beside the closet, and its own door in that.
  const [kl, kr] = far ? [l, x0 - .05 * k] : [x1 + .05 * k, r];
  const hostDoorX = far ? Math.min(host.doorX, kr - DOOR * k) : Math.max(host.doorX, kl + DOOR * k);
  if (doorX < doorLo || doorX > doorHi || kr - kl < HOST_WIDTH * k || f - n < (depth + HOST_DEPTH) * k || hostDoorX > Math.min(kr - .2 * k, doorHi)
    || hostDoorX < Math.max(kl + .2 * k, doorLo) || !rectInside(strip, frame.rings)) return undefined;
  // The host's floor: beside the closet the whole depth, and behind it.
  const [zb0, zb1] = inward > 0 ? [strip[3], z1] : [z0, strip[2]];
  const parts = far ? [...partsIn(frame, [s0, x0, z0, z1]), ...partsIn(frame, [x0, s1, zb0, zb1])]
    : [...partsIn(frame, [x1, s1, z0, z1]), ...partsIn(frame, [s0, x1, zb0, zb1])];
  return {
    closet: { strip, piece: partsIn(frame, strip), rect: strip, door: host.door, doorX, doorZ: edge, side: false, tier: 0 },
    host: { ...host, rect: [kl, kr, n, f], piece: parts, doorX: hostDoorX },
  };
}

/** The rooms a closet at `i` may be carved from, best first, each with whether the closet takes its far end: those
 * after it on its floor (at their end toward it), nearest first, then those before it (at their end toward it). */
export function closetHosts(rooms: readonly { closet?: boolean | undefined }[], i: number, placed: number, hasCell: (j: number) => boolean):
  [number, boolean][] {
  const after = Array.from({ length: Math.max(0, placed - i - 1) }, (_, n): [number, boolean] => [i + 1 + n, false]);
  const before = Array.from({ length: i }, (_, n): [number, boolean] => [i - 1 - n, true]);
  return [...after, ...before].filter(([j]) => !rooms[j]!.closet && hasCell(j));
}
