// Follows the drawn rails from a point, so a long tram or train strings its cars along the track it runs on: each
// step goes on along the heading, then settles back onto the nearest rail running that way. Pure geometry.
import type { CityMap } from "./city-map-data.ts";
import type { RailKind } from "./city-map-format.ts";
import type { Point2 } from "./street-path-types.ts";

/** A point on a rail and the way the rail runs there, as a unit vector. */
export interface RailPoint { x: number; z: number; dx: number; dz: number }

export interface RailFollower {
  /** Where `distance` units along the rail from (x, z) heading (dx, dz) leads; a negative distance goes back. */
  walk(x: number, z: number, dx: number, dz: number, distance: number): RailPoint;
}

const CELL = 6, STEP = .5;
// A rail further off than this is another track: double tracks lie about three metres apart, 1.25 units.
const SNAP = .55;
// A rail must run within about 45 degrees of the heading to be followed, so a crossing track is passed over.
const ALIGNED = .7;
const cellKey = (cx: number, cz: number): number => (cx + 32768) * 65536 + (cz + 32768);

const followers = new WeakMap<CityMap, Map<string, RailFollower>>();

/** The follower over a map's rails of one kind, built once per map. */
export function railFollower(map: CityMap, kind: RailKind): RailFollower {
  let byKind = followers.get(map);
  if (!byKind) followers.set(map, byKind = new Map());
  let follower = byKind.get(kind);
  if (!follower) byKind.set(kind, follower = buildFollower(map, kind));
  return follower;
}

/** The follower of one track alone, for a train that changes tracks: it never settles on the rail beside. */
export const trackFollower = (points: readonly Point2[]): RailFollower => buildFollower({ rails: [{ kind: "rail", points }] }, "rail");

function buildFollower(map: { readonly rails: readonly { readonly kind: RailKind; readonly points: readonly Point2[] }[] }, kind: RailKind): RailFollower {
  // Segments as flat numbers: ax, az, bx, bz, tx, tz, length.
  const segs: number[] = [], cells = new Map<number, number[]>();
  for (const rail of map.rails) {
    if (rail.kind !== kind) continue;
    for (let i = 0; i + 1 < rail.points.length; i++) {
      const [ax, az] = rail.points[i]!, [bx, bz] = rail.points[i + 1]!, length = Math.hypot(bx - ax, bz - az);
      if (length < 1e-6) continue;
      const at = segs.length / 7;
      segs.push(ax, az, bx, bz, (bx - ax) / length, (bz - az) / length, length);
      const x0 = Math.floor((Math.min(ax, bx) - SNAP) / CELL), x1 = Math.floor((Math.max(ax, bx) + SNAP) / CELL);
      const z0 = Math.floor((Math.min(az, bz) - SNAP) / CELL), z1 = Math.floor((Math.max(az, bz) + SNAP) / CELL);
      for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
        const key = cellKey(cx, cz);
        let list = cells.get(key);
        if (!list) cells.set(key, list = []);
        list.push(at);
      }
    }
  }
  const out: RailPoint = { x: 0, z: 0, dx: 1, dz: 0 };
  // Settles (x, z) onto the nearest rail running along (dx, dz), writing it to `out`; false when none is near.
  const settle = (x: number, z: number, dx: number, dz: number): boolean => {
    let best = SNAP;
    let found = false;
    for (const at of cells.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
      const o = at * 7, tx = segs[o + 4]!, tz = segs[o + 5]!, dot = tx * dx + tz * dz;
      if (Math.abs(dot) < ALIGNED) continue;
      const ax = segs[o]!, az = segs[o + 1]!, t = Math.max(0, Math.min(segs[o + 6]!, (x - ax) * tx + (z - az) * tz));
      const fx = ax + tx * t, fz = az + tz * t;
      if (Math.abs(x - fx) >= best || Math.abs(z - fz) >= best) continue;
      const distance = Math.hypot(x - fx, z - fz);
      if (distance >= best) continue;
      best = distance; found = true;
      out.x = fx; out.z = fz; out.dx = dot < 0 ? -tx : tx; out.dz = dot < 0 ? -tz : tz;
    }
    return found;
  };
  return {
    walk(x, z, dx, dz, distance) {
      const sign = distance < 0 ? -1 : 1;
      let px = x, pz = z, ux = dx * sign, uz = dz * sign, left = Math.abs(distance);
      while (left > 1e-9) {
        const step = Math.min(STEP, left);
        left -= step;
        px += ux * step; pz += uz * step;
        if (settle(px, pz, ux, uz)) { px = out.x; pz = out.z; ux = out.dx; uz = out.dz; }
      }
      return { x: px, z: pz, dx: ux * sign, dz: uz * sign };
    },
  };
}
