import type { TrafficPose } from "../../../shared/three/index.ts";
import { hashId } from "./street-vehicle-dots.ts";

// Only change the drawing. Keep link slots, clock, destinations, and authored overrides intact.
export function cycleAppearance(id: string, slot: number, chosen: string | undefined, local: boolean): Pick<TrafficPose, "vehicleModel" | "streetVariant"> {
  if (!local || chosen) return { vehicleModel: chosen };
  const n = hashId(id) % 100;
  if (slot === 2) return { vehicleModel: n < 55 ? "e-moped" : "moped" };
  if (n < (slot === 1 ? 24 : 12)) return { vehicleModel: "cargo-bike", streetVariant: n % 3 ? "bakfiets-family" : "bakfiets-freight" };
  if (slot === 1) return { vehicleModel: "e-bike" };
  return { vehicleModel: n < 56 ? "omafiets" : n < 68 ? "racer-bike" : n < 82 ? "e-bike" : "bicycle" };
}

export function amsterdamRoad(pose: TrafficPose): TrafficPose {
  if (!pose.id || (pose.mode !== "drive" && pose.mode !== "car") || pose.response || pose.vehicleModel) return pose;
  const n = hashId(pose.rideId || pose.id) % 100;
  if (n < 6 && !pose.rideId && !pose.passengers?.length && (pose.riderCount ?? 0) <= 1 && !pose.crowdRiders && !pose.parked)
    return { ...pose, vehicleModel: "moped", streetVariant: "motorcycle" };
  return n < 33 ? { ...pose, streetVariant: "touring" } : pose;
}
