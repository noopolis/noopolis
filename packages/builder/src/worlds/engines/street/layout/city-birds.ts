// The birds of a real map, worked out from the map and the clock alone, so a replay shows the same birds: flocks of
// pigeons on its squares, pedestrian streets and by its stops, which peck and stroll and get out of the way of anyone
// walking through, and gulls circling over its canals. Positions are in units; sizes and speeds are authored in
// metres and drawn at the people's scale (PER_METRE units a metre).
import { MODEL_PER_METRE, type Point } from "../../../shared/layout/index.ts";
import type { CityMap } from "./city-map-data.ts";
import { RESIDENT_SCALE, WALK_Y } from "./city-map-levels.ts";

export const PER_METRE = MODEL_PER_METRE * RESIDENT_SCALE;
export type BirdPose = "stand" | "peck" | "up" | "down" | "glide" | "flap";
export interface Flock { readonly x: number; readonly z: number; readonly birds: number; readonly seed: number }
export interface Gulls { readonly x: number; readonly z: number; readonly radius: number; readonly height: number; readonly seed: number }
export interface BirdSpots { readonly flocks: readonly Flock[]; readonly gulls: readonly Gulls[] }
export interface Bird { id: string; kind: "pigeon" | "gull"; pose: BirdPose; at: Point; heading: number }

const m = (metres: number): number => metres * PER_METRE;
// How far apart flocks sit along a pedestrian way, and gull circles along a canal; the share of those that hold one.
const WAY_STEP = m(45), WAY_SHARE = .3, STOP_SHARE = .5, CANAL_STEP = m(160), CANAL_SHARE = .45;
// A flock's spread; how close a walker comes before a pigeon walks off, and before it takes off.
const SPREAD = m(2.6), SHY = m(4.2), FLEE = .45, FLIGHT = m(2.8);
// A pigeon walks at 0.35 m/s when it moves; a gull glides at 9 m/s.
const STROLL = m(.35), GLIDE = m(9);

const hash = (a: number, b: number): number => {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const cellHash = (x: number, z: number, salt: number): number => hash(Math.round(x * 8) + salt * 7919, Math.round(z * 8));

// Points every `step` units along a polyline.
function along(points: readonly (readonly [number, number])[], step: number, visit: (x: number, z: number) => void): void {
  let carried = step / 2;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1]!, [bx, bz] = points[i]!, length = Math.hypot(bx - ax, bz - az);
    for (; carried < length; carried += step) visit(ax + (bx - ax) * carried / length, az + (bz - az) * carried / length);
    carried -= length;
  }
}

const spotsOf = new WeakMap<CityMap, BirdSpots>();
/** Where the map's birds live: pigeon flocks and gull circles, fixed by the map. */
export function birdSpots(map: CityMap): BirdSpots {
  let spots = spotsOf.get(map);
  if (spots) return spots;
  const flocks: Flock[] = [], gulls: Gulls[] = [];
  const flock = (x: number, z: number, salt: number): void => {
    const seed = cellHash(x, z, salt);
    flocks.push({ x, z, birds: 5 + Math.floor(seed * 9), seed: Math.floor(seed * 1e9) });
  };
  for (const cover of map.cover) {
    if (cover.kind !== "square") continue;
    const [l, r, n, f] = cover.box, x = (l + r) / 2, z = (n + f) / 2;
    if (r - l > m(12) && f - n > m(12)) flock(x, z, 1);
  }
  for (const way of map.ways) {
    if (way.kind !== "pedestrian" && way.kind !== "footway") continue;
    along(way.points, WAY_STEP, (x, z) => { if (cellHash(x, z, 2) < WAY_SHARE) flock(x, z, 3); });
  }
  for (const stop of map.stops) {
    const [x, z] = stop.at, side = cellHash(x, z, 4);
    if (side < STOP_SHARE) flock(x + m(6) * Math.cos(side * 40), z + m(6) * Math.sin(side * 40), 5);
  }
  for (const canal of map.canals) along(canal.points, CANAL_STEP, (x, z) => {
    const seed = cellHash(x, z, 6);
    if (seed < CANAL_SHARE) gulls.push({ x, z, radius: m(14 + seed * 30), height: m(9 + seed * 24), seed: Math.floor(seed * 1e9) });
  });
  spotsOf.set(map, spots = { flocks, gulls });
  return spots;
}

/** The nearest of `walkers` to (x, z), as its offset and distance; none farther than `reach`. */
export function nearestWalker(walkers: readonly { at?: Point | undefined }[], x: number, z: number, reach: number): [number, number, number] | undefined {
  let best: [number, number, number] | undefined, bestD = reach;
  for (const { at } of walkers) {
    if (!at) continue;
    const dx = (at[0] ?? x) - x, dz = (at[2] ?? z) - z;
    if (Math.abs(dx) > bestD || Math.abs(dz) > bestD) continue;
    const d = Math.hypot(dx, dz);
    if (d < bestD) { bestD = d; best = [dx, dz, d]; }
  }
  return best;
}

/** A flock's pigeons at `seconds` into the session, given the walkers near it. */
export function pigeons(flock: Flock, seconds: number, walkers: readonly { at?: Point | undefined }[], ground = WALK_Y, out: Bird[] = []): Bird[] {
  const near = walkers.length ? nearestWalker(walkers, flock.x, flock.z, SPREAD + SHY) : undefined;
  for (let i = 0; i < flock.birds; i++) {
    const a = hash(flock.seed, i), b = hash(i, flock.seed), period = 3 + a * 4, beat = seconds / period + b;
    const turn = Math.floor(beat), phase = beat - turn;
    // Each beat the bird turns to a new heading, strolls for the first third of it and pecks or looks round after.
    const heading = hash(flock.seed + turn, i) * Math.PI * 2, walked = Math.min(phase, .33) * period * STROLL;
    const r = SPREAD * Math.sqrt(a), t = b * Math.PI * 2;
    let x = flock.x + r * Math.cos(t) + Math.cos(heading) * walked, z = flock.z + r * Math.sin(t) + Math.sin(heading) * walked;
    let y = ground, pose: BirdPose = phase < .33 ? "stand" : hash(turn, i + 7) < .6 && Math.sin(phase * 40 + i) > -.2 ? "peck" : "stand";
    let face = heading;
    if (near) {
      const dx = x - (flock.x + near[0]), dz = z - (flock.z + near[1]), d = Math.hypot(dx, dz) || 1e-6;
      const shove = Math.max(0, SHY - d) / SHY;
      if (shove > 0) {
        x += dx / d * shove * SHY;
        z += dz / d * shove * SHY;
        face = Math.atan2(dz, dx);
        // Close enough and it takes off, wings beating, rising the closer the walker comes.
        const lift = Math.max(0, shove - FLEE) / (1 - FLEE);
        y += lift * FLIGHT;
        pose = lift > 0 ? (Math.floor(seconds * 9 + i) % 2 ? "up" : "down") : "stand";
      }
    }
    out.push({ id: `pigeon/${flock.seed}/${i}`, kind: "pigeon", pose, at: [x, y, z], heading: face });
  }
  return out;
}

/** A circle's gulls at `seconds`: two or three wheeling round it, now gliding, now beating their wings. */
export function gulls(circle: Gulls, seconds: number, ground = WALK_Y, out: Bird[] = []): Bird[] {
  const count = 1 + (circle.seed % 3), spin = GLIDE / circle.radius * (circle.seed % 2 ? 1 : -1);
  for (let i = 0; i < count; i++) {
    const offset = hash(circle.seed, i) * Math.PI * 2, angle = seconds * spin + offset;
    const wobble = circle.radius * (.85 + .15 * Math.sin(seconds * .21 + i));
    const x = circle.x + Math.cos(angle) * wobble, z = circle.z + Math.sin(angle) * wobble;
    const y = ground + circle.height + m(1.5) * Math.sin(seconds * .37 + offset);
    const cycle = (seconds / 7 + hash(i, circle.seed)) % 1, flapping = cycle < .18;
    const pose: BirdPose = flapping && Math.floor(seconds * 5 + i) % 2 ? "flap" : "glide";
    out.push({ id: `gull/${circle.seed}/${i}`, kind: "gull", pose, at: [x, y, z], heading: angle + Math.sign(spin) * Math.PI / 2 });
  }
  return out;
}
