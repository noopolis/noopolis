// The streets under the bus lines, for the session's road data: buses also drive where no car route goes.
import type { CityMap } from "./city-map-data.ts";
import { WAY_AREA, WAY_ONEWAY, WAY_TUNNEL } from "./city-map-format.ts";
import { projectOnSegment } from "./city-map-plane.ts";
import { DRIVABLE_WAYS, wayHalfWidth } from "./city-map-way-width.ts";
import type { Point2 } from "./street-path-types.ts";

const CELL = 8, NEAR = 2.5, cellOf = (x: number, z: number): number => (Math.floor(x / CELL) + 32768) * 65536 + Math.floor(z / CELL) + 32768;

/** One street after the other, `;` between them: half its width (below zero for a one-way street), its first point and the
 * steps to the next ones, all in hundredths of a scene unit. */
export function packBusStreets(map: CityMap, busPaths: readonly (readonly number[][])[]): string {
  const lines = new Map<number, [Point2, Point2][]>();
  for (const path of busPaths) for (let i = 0; i + 1 < path.length; i++) {
    const [, ax = 0, , az = 0] = path[i]!, [, bx = 0, , bz = 0] = path[i + 1]!, piece: [Point2, Point2] = [[ax, az], [bx, bz]], steps = Math.ceil(Math.hypot(bx - ax, bz - az) / 4) || 1;
    for (let k = 0, last = -1; k <= steps; k++) {
      const key = cellOf(ax + (bx - ax) * k / steps, az + (bz - az) * k / steps);
      if (key === last) continue;
      const list = lines.get(key);
      if (!list) lines.set(key, [piece]); else if (!list.includes(piece)) list.push(piece);
      last = key;
    }
  }
  // Whether a bus line passes beside this piece of a street, or runs along it.
  const used = (a: Point2, b: Point2, reach: number, along: boolean): boolean => {
    const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])) || 1;
    for (let k = 0; k <= steps; k++) {
      const at: Point2 = [a[0] + (b[0] - a[0]) * k / steps, a[1] + (b[1] - a[1]) * k / steps];
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++)
        for (const [from, to] of lines.get(cellOf(at[0] + i * reach, at[1] + j * reach)) ?? []) {
          if (projectOnSegment(at, from, to).distance >= reach) continue;
          const dot = (b[0] - a[0]) * (to[0] - from[0]) + (b[1] - a[1]) * (to[1] - from[1]);
          if (!along || Math.abs(dot) > .8 * Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.hypot(to[0] - from[0], to[1] - from[1])) return true;
        }
    }
    return false;
  };
  const out: string[] = [];
  for (const way of map.ways) {
    // Some buses go through a pedestrian street.
    const onFoot = way.kind === "pedestrian" && !(way.flags & WAY_AREA);
    if (!onFoot && !DRIVABLE_WAYS.has(way.kind) || way.flags & WAY_TUNNEL) continue;
    const half = wayHalfWidth(way), width = Math.floor(half * 100 + 1e-6) * (way.flags & WAY_ONEWAY ? -1 : 1);
    let run: number[] = [], x = 0, z = 0;
    const end = (): void => { if (run.length) out.push(run.join(",")); run = []; };
    for (let i = 0; i + 1 < way.points.length; i++) {
      const a = way.points[i]!, b = way.points[i + 1]!;
      if (!used(a, b, onFoot ? half : half + NEAR, onFoot)) { end(); continue; }
      if (!run.length) { x = Math.round(a[0] * 100); z = Math.round(a[1] * 100); run.push(width, x, z); }
      const X = Math.round(b[0] * 100), Z = Math.round(b[1] * 100);
      run.push(X - x, Z - z); x = X; z = Z;
    }
    end();
  }
  return out.join(";");
}
