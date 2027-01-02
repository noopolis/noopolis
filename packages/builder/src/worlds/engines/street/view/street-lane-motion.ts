import type { LanePoint } from "../layout/street-crowd-lanes.ts";
import { ROOM_STRIDE } from "../layout/street-crowd-room.ts";

// A place in a lane is reused at each lap. A path change, doorway or skipped walk
// gets a fresh placement. A short lap cannot be recognised by distance alone.
export function sameWalk(a: LanePoint, b: LanePoint, distance: number): boolean {
  if (a.room !== b.room || a.lap !== b.lap || a.dir !== b.dir || b.tick <= a.tick) return false;
  const along = (b.along - a.along) * b.dir;
  // Allow for sway, the outside of a bend and a companion stepping aside.
  const reach = 1.5 * (b.tick - a.tick) * b.speed + .4;
  if (along < 0 || along > reach || distance > reach) return false;
  const { nodes, step, house } = a.room;
  const first = Math.round(Math.min(a.along, b.along) / step), last = Math.round(Math.max(a.along, b.along) / step);
  for (let i = first; i <= last; i++) {
    const p = i * ROOM_STRIDE;
    if (nodes[p + 9]) return false;
    if (!house || !along) continue;
    const t = (i * step - a.along) * b.dir / along;
    if (t <= 0 || t >= 1) continue;
    const side = a.side + (b.side - a.side) * t;
    if (house(nodes[p]! + nodes[p + 3]! * side, nodes[p + 2]! + nodes[p + 4]! * side)) return false;
  }
  return true;
}

// Follow the pavement around bends. Interpolate the distance along it and the
// lateral offset, then apply the same centre line and normal used for placement.
export function walkBetween(at: LanePoint, a: LanePoint, b: LanePoint, left: number, data: Float32Array, offset: number): void {
  at.tick = b.tick + (a.tick - b.tick) * left;
  at.along = b.along + (a.along - b.along) * left;
  at.side = b.side + (a.side - b.side) * left;
  const { nodes, count, step } = at.room, s = at.along / step;
  const node = Math.min(count - 2, Math.floor(s)), t = s - node, u = 1 - t;
  const p = node * ROOM_STRIDE, q = p + ROOM_STRIDE;
  data[offset] = nodes[p]! * u + nodes[q]! * t + (nodes[p + 3]! * u + nodes[q + 3]! * t) * at.side;
  data[offset + 2] = nodes[p + 2]! * u + nodes[q + 2]! * t + (nodes[p + 4]! * u + nodes[q + 4]! * t) * at.side;
}
