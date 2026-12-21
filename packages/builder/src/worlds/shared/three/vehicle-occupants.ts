// Who rides in an enclosed vehicle: its driver, its named passengers, then crowd riders up to the reported count.
import type { EnclosedVehicleModel } from "./vehicle-interiors.ts";

interface OccupiedPose {
  id?: string | undefined; vehicleId?: unknown; parked?: boolean | undefined; driver?: unknown; passengers?: unknown;
  riderCount?: unknown; crowdRiders?: unknown;
}

export function vehicleOccupants(model: EnclosedVehicleModel, pose: OccupiedPose, maxSeats = 24): string[] {
  const ids: string[] = [];
  if (model === "car" && !pose.parked && typeof pose.driver === "string" && pose.driver) ids.push(pose.driver);
  if (Array.isArray(pose.passengers)) {
    for (const rider of pose.passengers) if (typeof rider === "string" && rider && !ids.includes(rider)) ids.push(rider);
  }
  const reported = typeof pose.riderCount === "number" && Number.isFinite(pose.riderCount) ? Math.round(pose.riderCount)
    : typeof pose.crowdRiders === "number" && Number.isFinite(pose.crowdRiders) ? Math.round(pose.crowdRiders) : 0;
  const target = Math.min(maxSeats, Math.max(ids.length, reported));
  const baseId = String(pose.vehicleId ?? pose.id ?? model);
  let names = riderIds.get(baseId);
  if (!names) { if (riderIds.size > 4096) riderIds.clear(); riderIds.set(baseId, names = []); }
  for (let i = ids.length; i < target; i++) ids.push(names[i] ??= `crowd-rider.${baseId}.${i}`);
  return ids;
}
// The made-up riders' ids by vehicle, built once rather than every frame.
const riderIds = new Map<string, string[]>();
