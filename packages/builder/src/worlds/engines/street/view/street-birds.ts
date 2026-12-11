// The map's birds to draw now: only those over the ground in view and only when the camera is close enough for a
// pigeon or a gull to be more than a speck, each drawn as one of a few shared pose meshes.
import type { AxisView, Point } from "../../../shared/layout/index.ts";
import { dot, visibleGroundBounds } from "../../../shared/layout/index.ts";
import { materialRgb, type TrafficInstance } from "../../../shared/three/index.ts";
import { birdSpots, gulls, pigeons, PER_METRE, type Bird } from "../layout/city-birds.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { WALK_Y } from "../layout/city-map-levels.ts";
import { canalBoatTraffic } from "./street-canal-boats.ts";
import { gullMesh, pigeonMesh, type GullPose, type PigeonPose } from "../three/bird-models.ts";

// A pigeon's grey, which tints its body and wings.
const PIGEON = materialRgb("#8a8f99");
// Pixels a unit below which pigeons, then gulls, are not drawn from a parallel view, and how far past the view's edge a
// flock still is. From a real eye, how near a flock or a gull circle must be: a pigeon farther than some 45 m, or a gull
// past 300 m, is a few pixels.
export const PIGEON_SCALE = 14, GULL_SCALE = 4, PIGEON_REACH = 45 * PER_METRE, GULL_REACH = 300 * PER_METRE;
const PAD = 4;

const instance = (bird: Bird, near: boolean): TrafficInstance => ({
  id: bird.id, mode: "boat", model: "boat", at: bird.at, heading: bird.heading,
  turn: [Math.cos(bird.heading), Math.sin(bird.heading)], scale: PER_METRE, step: 0, ink: PIGEON,
  mesh: bird.kind === "pigeon" ? pigeonMesh(bird.pose as PigeonPose, near) : gullMesh(bird.pose as GullPose, near),
});

/** The birds in view `seconds` into the session, the pigeons shying from `walkers`. */
export function birdTraffic(map: CityMap | undefined, seconds: number, camera: AxisView, walkers: readonly { at?: Point | undefined }[]): TrafficInstance[] {
  const eye = camera.perspective?.eye;
  if (!map || map.hasTerrain || (!eye && camera.scale < GULL_SCALE)) return [];
  const spots = birdSpots(map), birds: Bird[] = [], [l, r, n, f] = visibleGroundBounds(camera, WALK_Y, PAD);
  const inView = (x: number, z: number, reach: number): boolean => x >= l && x <= r && z >= n && z <= f &&
    (!eye || Math.hypot(x - (eye[0] ?? 0), WALK_Y - (eye[1] ?? 0), z - (eye[2] ?? 0)) < reach);
  if (eye || camera.scale >= PIGEON_SCALE) for (const flock of spots.flocks) if (inView(flock.x, flock.z, PIGEON_REACH)) pigeons(flock, seconds, walkers, WALK_Y, birds);
  for (const circle of spots.gulls) if (inView(circle.x, circle.z, GULL_REACH)) gulls(circle, seconds, WALK_Y, birds);
  const lens = camera.perspective, origin = lens ? dot(lens.eye, camera.front) : 0;
  return birds.map((bird) => {
    const scale = lens ? lens.focal / Math.max(lens.near, origin - dot(bird.at, camera.front)) : camera.scale;
    return instance(bird, scale * PER_METRE * (bird.kind === "pigeon" ? .34 : 1.36) >= 32);
  });
}

/** What moves on the water and in the air: the canal boats, then the birds. */
export const boatsAndBirds = (map: CityMap | undefined, seconds: number, camera: AxisView, walkers: readonly { at?: Point | undefined }[]): TrafficInstance[] =>
  canalBoatTraffic(map, seconds, camera).concat(birdTraffic(map, seconds, camera, walkers));
