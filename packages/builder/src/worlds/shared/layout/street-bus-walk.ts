import { modeSpeedUnitsPerSecond } from "@noopolis/model";
import type { Pose4 } from "./indoor-walk.ts";
import type { SampledPath } from "./street-paths-graph.ts";
import type { Point3 } from "./street-turns.ts";
import { indoorLegsTiming } from "./vertical-links.ts";

// One step of a walker. Routes through a building also carry the floor and the scale.
export interface FootPose {
  at: Point3;
  mode?: string | undefined;
  heading: number;
  stride: number;
  scale?: number | undefined;
  surface?: string | undefined;
  inside?: { id: string; floor: number } | undefined;
}
export type FootRoute = (progress: number, scale?: number) => FootPose;

// A door or stop a bus passenger walks to or from. `indoor` is the building's own router.
export interface BusPlace {
  at: Point3;
  door?: Point3 | undefined;
  inside?: unknown;
  interiorScale?: number | undefined;
  indoor?: ((from?: BusPlace, to?: BusPlace) => FootRoute & { legs?: readonly { span: number; rideSeconds?: number | undefined }[] }) | undefined;
}
export interface FootQueue { distance: number; path: Pick<SampledPath, "atDistance"> }

const indoorPaths = new WeakMap<BusPlace, Map<boolean, { at: FootRoute; length: number }>>();

// Reuse the exact corridor, door and stairs shown by the adjacent cutaway.
function indoorLeg(place: BusPlace, leaving: boolean): { at: FootRoute; length: number } | null {
  const door = place.door;
  if (!door) return null;
  let paths = indoorPaths.get(place);
  if (!paths) { paths = new Map(); indoorPaths.set(place, paths); }
  let leg = paths.get(leaving);
  if (!leg) {
    const from = leaving ? place.at : door, to = leaving ? door : place.at;
    const route = place.indoor?.(leaving ? place : undefined, leaving ? undefined : place);
    let length = route ? route(1).stride : Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    if (route?.legs?.some((l) => l.rideSeconds && l.rideSeconds > 0)) {
      const walkSpeed = modeSpeedUnitsPerSecond("walk", place.interiorScale ?? 1);
      length = indoorLegsTiming(route.legs, walkSpeed).totalSeconds * walkSpeed;
    }
    const at: FootRoute = route || ((p) => ({ at: [from[0] + (to[0] - from[0]) * p, from[1] + (to[1] - from[1]) * p, from[2] + (to[2] - from[2]) * p],
      mode: "walk", heading: Math.atan2(to[2] - from[2], to[0] - from[0]), stride: length * p }));
    leg = { at, length };
    paths.set(leaving, leg);
  }
  return leg;
}

export function busFootDistance(place: BusPlace, path: Pick<SampledPath, "length">, leaving: boolean): number {
  return path.length + (indoorLeg(place, leaving)?.length || 0);
}

export function observedFoot(step: FootPose, pose: Pose4, spread = 0): FootPose {
  const [x, y, z, heading] = pose;
  return { ...step, mode: "walk", at: [x - Math.sin(heading) * spread, y, z + Math.cos(heading) * spread], heading };
}

export function busFootPose(place: BusPlace, path: SampledPath, leaving: boolean, progress: number, scale?: number, queue?: FootQueue | null, observed?: Pose4 | null): FootPose {
  const inside = indoorLeg(place, leaving), length = inside?.length || 0;
  const distance = Math.max(0, Math.min(1, progress)) * (path.length + length + (queue?.distance || 0));
  if (length && (leaving ? distance < length : distance >= path.length)) {
    const step = inside!.at((leaving ? distance : distance - path.length) / length, scale);
    return observed && !place.inside ? observedFoot(step, observed) : step;
  }
  const metres = leaving ? distance - length : distance;
  if (queue?.distance && metres > path.length) {
    const slot: FootPose = { ...queue.path.atDistance(metres - path.length), stride: metres };
    if (!observed || progress >= 1) return slot;
    const curb = path.at(1).at;
    const gap = Math.hypot(observed[0] - curb[0], observed[1] - curb[1], observed[2] - curb[2]);
    const spread = Math.max(0, 1 - gap / queue.distance);
    const here = observedFoot(slot, observed);
    here.at = [0, 1, 2].map((i) => here.at[i]! + (slot.at[i]! - curb[i]!) * spread) as Point3;
    return here;
  }
  const step = { ...path.at(path.length ? metres / path.length : 0), stride: Math.max(0, metres) };
  return observed ? observedFoot(step, observed) : step;
}
