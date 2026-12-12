// The street shot's walkable surface. Distances are in the same model metres as the people and traffic.
import { metres, pointInRing, screenToPlane, type SceneCamera, type WorldFloor } from "../../../shared/layout/index.ts";
import { onWater } from "./city-bridge-arches.ts";
import { onBridgeDeck } from "./city-bridge-decks.ts";
import type { CityMap } from "./city-map-data.ts";
import { WALK_Y } from "./city-map-levels.ts";
import { lineIndex, projectOnSegment } from "./city-map-plane.ts";
import { drawScale, type StreetScene } from "./street-scene.ts";
import { roomLevels, shotWorld, type ShotRoom, type ShotObstacle } from "./street-shot-world.ts";
import type { ShotPose, Vec3 } from "./street-shot.ts";

export interface WalkFloor extends ShotRoom { inside: WorldFloor }
export interface WalkSpace {
  metre: number;
  floor(x: number, z: number): number;
  clear(x: number, z: number): boolean;
}
export interface Stride { forward: number; right: number; run: boolean }

export function walkSpace(city: StreetScene, map: CityMap | undefined, room: WalkFloor | undefined, vehicles: readonly ShotObstacle[]): WalkSpace {
  const metre = metres(1) * drawScale(city), margin = .3 * metre;
  const [l, r, n, f] = city.bounds, world = shotWorld(map, room, vehicles);
  const channel = city.canal ? city.channelX : city.canalX, width = city.canal ? city.channelWidth : city.canalWidth;
  const floor = (x: number, z: number): number => room ? room.inside.base : WALK_Y + (map?.groundOffset(x, z) ?? 0);
  const open = (x: number, z: number): boolean => {
    const base = floor(x, z);
    // A car's roof may be below the eye. Test the shins too.
    if (!world.open(x, base + .3 * metre, z) || !world.open(x, base + 1.65 * metre, z)) return false;
    if (room) return true;
    if (x < l || x > r || z < n || z > f) return false;
    if (map) return (!map.outline.length || pointInRing([x, z], map.outline)) && (!onWater(map, x, z) || onBridgeDeck(map, x, z));
    if (channel != null && width && Math.abs(x - channel) <= width / 2) return false;
    if (city.waterPolygons?.some(ring => pointInRing([x, z], ring))) return false;
    for (const b of city.buildings.values()) {
      if (b.kind !== "park" && Math.abs(x - b.x) < b.shell.width / 2 && Math.abs(z - b.z) < b.shell.depth / 2) return false;
    }
    return true;
  };
  return { metre, floor, clear(x, z) {
    if (!open(x, z) || !open(x + margin, z) || !open(x - margin, z) || !open(x, z + margin) || !open(x, z - margin)) return false;
    if (room) {
      for (const [a, b] of room.inside.partitions) {
        if (projectOnSegment([x, z], [a[0], a[2]], [b[0], b[2]]).distance < margin) return false;
      }
    } else if (map && barriers(map).near([x, z], margin)) return false;
    return true;
  } };
}

const walls = new WeakMap<CityMap, ReturnType<typeof lineIndex>>();
function barriers(map: CityMap): ReturnType<typeof lineIndex> {
  let index = walls.get(map);
  if (!index) walls.set(map, index = lineIndex(map.barriers.filter(b => b.kind !== "kerb").map(b => b.points)));
  return index;
}

// The screen centre on the actual floor. On a slope refine the projection using the terrain at that point.
export function walkOrigin(view: SceneCamera, map?: CityMap, room?: WalkFloor): Vec3 {
  const point = (y: number): Vec3 => screenToPlane(view, view.w / 2, view.h / 2, y);
  let at = point(room?.inside.base ?? WALK_Y);
  if (map?.hasTerrain && !room) for (let i = 0; i < 4; i++) at = point(WALK_Y + map.groundOffset(at[0], at[2]));
  return at;
}

// Search only on entry or when a moving vehicle takes the spot. A normal step never jumps over an obstacle.
export function clearSpot(space: WalkSpace, at: Vec3, limit = 80): Vec3 | undefined {
  const [x, , z] = at;
  if (space.clear(x, z)) return [x, space.floor(x, z), z];
  for (let m = .2; m <= limit; m *= 1.35) {
    const samples = Math.min(64, Math.ceil(8 + m * 4));
    for (let i = 0; i < samples; i++) {
      const angle = i * 2 * Math.PI / samples, radius = space.metre * m;
      const px = x + radius * Math.cos(angle), pz = z + radius * Math.sin(angle);
      if (space.clear(px, pz)) return [px, space.floor(px, pz), pz];
    }
  }
  return undefined;
}

export function walkStep(space: WalkSpace, at: Vec3, yaw: number, stride: Stride, dt: number): Vec3 {
  const { forward, right, run } = stride, length = Math.hypot(forward, right);
  if (!length) return at;
  const distance = (run ? 3.5 : 1.4) * dt, steps = Math.max(1, Math.ceil(distance / .12));
  const k = distance * space.metre / (steps * length), s = Math.sin(yaw), c = Math.cos(yaw);
  const dx = (right * c - forward * s) * k, dz = -(forward * c + right * s) * k;
  let [x, , z] = at;
  for (let i = 0; i < steps; i++) {
    // Slide along an obstruction when only one axis is blocked.
    if (space.clear(x + dx, z + dz)) { x += dx; z += dz; }
    else if (dx && space.clear(x + dx, z)) x += dx;
    else if (dz && space.clear(x, z + dz)) z += dz;
    else break;
  }
  return [x, space.floor(x, z), z];
}

export function firstPersonPose(at: Vec3, height: number, yaw: number, tilt: number, room?: ShotRoom): ShotPose {
  const y = Math.min(at[1] + height, room ? roomLevels(room).ceiling - .1 : Infinity);
  const reach = 4 * Math.cos(tilt);
  return { eye: [at[0], y, at[2]], fov: 64,
    look: [at[0] - reach * Math.sin(yaw), y - 4 * Math.sin(tilt), at[2] - reach * Math.cos(yaw)] };
}
