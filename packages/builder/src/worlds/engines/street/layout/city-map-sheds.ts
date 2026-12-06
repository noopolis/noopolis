// The geometry of a station's train sheds as glass vaults (the view draws them, three/city-train-sheds.ts): each
// spans its footprint's short side in an arch from the eaves to its crown, on ribs at a steel bay's spacing, with
// columns at the rib feet where no track runs and warm lamps hung over the platforms under it.
import { inFootprint, orientedBox } from "../../../shared/layout/footprint-geometry.ts";
import type { CityMap } from "./city-map-data.ts";
import type { MapBuilding } from "./city-map-buildings.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { GROUND_Y, RAILWAY_PLATFORM_Y } from "./city-map-levels.ts";
import { ringCentre } from "./city-map-plane.ts";
import { cityRailElevation } from "./city-transit-elevation.ts";
import type { Point2 } from "./street-path-types.ts";

const metres = (m: number): number => m / CITY_UNIT;
// The steel bay between two ribs, the lamps' spacing along a platform and their height over it.
export const RIB_BAY = metres(8), LAMP_BAY = metres(12), LAMP_HEIGHT = metres(4.6);
// How near a track may come to a column's foot: a track's half-width of train and some room.
const TRACK_CLEAR = metres(2.6);

/** A shed's frame: along `u` from `from` to `to`, across `v` about `mid` by `half`, its eaves and crown heights. */
export interface ShedFrame { building: MapBuilding; u: Point2; v: Point2; from: number; to: number; mid: number; half: number; eave: number; crown: number }

/** The sheds of the map, framed along their long side. */
export function shedFrames(map: CityMap): ShedFrame[] {
  return map.buildings.filter((b) => b.shed).map((building) => {
    const { u, v, lo, hi } = orientedBox(building.rings[0] ?? []);
    return { building, u, v, from: lo[0], to: hi[0], mid: (lo[1] + hi[1]) / 2, half: (hi[1] - lo[1]) / 2,
      eave: GROUND_Y + building.base, crown: GROUND_Y + building.top };
  });
}

/** The world point at `a` along a shed and `s` across it (-1 one eave, 1 the other), at the vault's height there. */
export function vaultPoint(frame: ShedFrame, a: number, s: number): [number, number, number] {
  const b = frame.mid + s * frame.half;
  return [frame.u[0] * a + frame.v[0] * b, frame.eave + (frame.crown - frame.eave) * Math.sqrt(Math.max(0, 1 - s * s)),
    frame.u[1] * a + frame.v[1] * b];
}

/** The ribs' places along a shed: one at each end and at a bay's spacing between. */
export function ribStations(frame: ShedFrame): number[] {
  const count = Math.max(1, Math.round((frame.to - frame.from) / RIB_BAY));
  return Array.from({ length: count + 1 }, (_, k) => frame.from + (frame.to - frame.from) * k / count);
}

// The railway track segments of the map that pass within a track's clearance of a shed (ax, az, bx, bz each).
function tracksNear(map: CityMap, frame: ShedFrame): number[] {
  const corners = [frame.from, frame.to].flatMap((a) => [vaultPoint(frame, a, -1), vaultPoint(frame, a, 1)]);
  const l = Math.min(...corners.map((p) => p[0])) - TRACK_CLEAR, r = Math.max(...corners.map((p) => p[0])) + TRACK_CLEAR;
  const n = Math.min(...corners.map((p) => p[2])) - TRACK_CLEAR, f = Math.max(...corners.map((p) => p[2])) + TRACK_CLEAR;
  const near: number[] = [];
  for (const rail of map.rails) {
    if (rail.kind !== "rail") continue;
    for (let i = 0; i + 1 < rail.points.length; i++) {
      const [ax, az] = rail.points[i]!, [bx, bz] = rail.points[i + 1]!;
      if (Math.max(ax, bx) >= l && Math.min(ax, bx) <= r && Math.max(az, bz) >= n && Math.min(az, bz) <= f) near.push(ax, az, bx, bz);
    }
  }
  return near;
}

// The distance from a point to the nearest of some track segments.
function trackGap(tracks: readonly number[], [x, z]: Point2): number {
  let gap = Infinity;
  for (let i = 0; i + 3 < tracks.length; i += 4) {
    const ax = tracks[i]!, az = tracks[i + 1]!, dx = tracks[i + 2]! - ax, dz = tracks[i + 3]! - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    gap = Math.min(gap, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return gap;
}

/** The feet of a shed's columns: under every other rib's ends, wherever no track runs. */
export function shedColumns(map: CityMap, frame: ShedFrame): Point2[] {
  // A track farther than the clearance from the whole shed is no nearer any of its feet.
  const feet: Point2[] = [], tracks = tracksNear(map, frame);
  ribStations(frame).forEach((a, k) => {
    if (k % 2) return;
    for (const s of [-1, 1]) {
      const [x, , z] = vaultPoint(frame, a, s);
      if (trackGap(tracks, [x, z]) > TRACK_CLEAR) feet.push([x, z]);
    }
  });
  return feet;
}

/** The lamps hung under a shed: along the middle of each platform it covers, a lamp bay apart, and their height. */
export function shedLamps(map: CityMap, frame: ShedFrame): { at: Point2; y: number }[] {
  const lamps: { at: Point2; y: number }[] = [], elev = cityRailElevation(map);
  for (const cover of map.cover) {
    const ring = cover.rings[0];
    if (cover.kind !== "platform" || !ring || ring.length < 3 || !inFootprint(ringCentre(ring), frame.building.rings)) continue;
    const platY = elev.platformYAt(cover) ?? RAILWAY_PLATFORM_Y;
    const { u, v, lo, hi } = orientedBox(ring), mid = (lo[1] + hi[1]) / 2, count = Math.floor((hi[0] - lo[0]) / LAMP_BAY);
    for (let k = 0; k < count; k++) {
      const a = lo[0] + (k + .5) * (hi[0] - lo[0]) / count;
      const at: Point2 = [u[0] * a + v[0] * mid, u[1] * a + v[1] * mid];
      if (inFootprint(at, frame.building.rings)) lamps.push({ at, y: platY + LAMP_HEIGHT });
    }
  }
  return lamps;
}
