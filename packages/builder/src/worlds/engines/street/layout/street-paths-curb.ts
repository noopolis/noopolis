import { sampledPath } from "../../../shared/layout/street-paths-graph.ts";
import type { PathGraph, PathNode, Point3, StreetStop } from "./street-path-types.ts";

export interface CurbPath {
  atDistance(metres: number): { at: Point3 };
}
export interface CurbSeat {
  at: Point3;
  distance: number;
  path?: CurbPath;
}

// A queue can extend only along uninterrupted sidewalk next to the signed curb.
// Stop at a corner, crossing or another stop, whichever comes first.
export function curbQueue(stop: StreetStop, walk: PathGraph, signed: Set<PathNode>, scale: number): CurbSeat[] {
  const first: CurbSeat = { at: stop.walk, distance: 0 };
  const root = walk.nodeAt(stop.walk);
  if (!root) return [first];
  const nx = stop.ride[0] - stop.walk[0], nz = stop.ride[2] - stop.walk[2];
  const normal = Math.hypot(nx, nz);
  if (!normal) return [first];
  const spacing = .7 * scale, limits = 8 * scale;
  const sides = [-1, 1].map(side => {
    const x = -side * nz / normal, z = side * nx / normal, edges = [];
    let node = root, metres = 0;
    while (metres < 2 * limits) {
      const step = [...node.out].find(([, e]) => e.surface === "sidewalk" &&
        ((e.to[0] - e.from[0]) * x + (e.to[2] - e.from[2]) * z) > .995 * e.length);
      if (!step) break;
      const [next, edge] = step;
      edges.push({ ...edge, mode: "walk" });
      metres += edge.length;
      if (signed.has(next)) { metres /= 2; break; }
      node = next;
    }
    const path = sampledPath(edges) as CurbPath | null, seats: CurbSeat[] = [];
    if (!path) return seats;
    for (let distance = spacing; distance <= Math.min(limits, metres - spacing / 2); distance += spacing)
      seats.push({ at: path.atDistance(distance).at, distance, path });
    return seats;
  });
  const queue = [first];
  for (let i = 0; i < Math.max(...sides.map(s => s.length)); i++)
    for (const side of sides) { const seat = side[i]; if (seat) queue.push(seat); }
  return queue;
}
