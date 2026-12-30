// How the street view draws road vehicles as dots from afar: cabin lengths, the dot-to-mesh fade and dot colours.
import { walkerGroupColor, type GroupColorKey } from "../../../shared/layout/index.ts";
import type { TrafficPose } from "../../../shared/three/index.ts";

export function vehicleCabinHalfLength(mode: string | undefined): number {
  if (mode === "train" || mode === "rail") return 2.4;
  if (mode === "tram" || mode === "bus") return 1.65;
  if (mode === "drive" || mode === "car" || mode === "van" || mode === "taxi") return 0.55;
  return 0.4;
}

export const ROAD_DOT_MODES: ReadonlySet<string> = new Set(["car", "drive", "van", "taxi"]);
const VEHICLE_FAR_FULL_PX = 4.5;
const VEHICLE_NEAR_FULL_PX = 9.0;

export function roadVehicleLod(vehiclePx: number): { dotAlpha: number; meshAlpha: number } {
  if (!Number.isFinite(vehiclePx) || vehiclePx <= VEHICLE_FAR_FULL_PX) return { dotAlpha: 1, meshAlpha: 0 };
  if (vehiclePx >= VEHICLE_NEAR_FULL_PX) return { dotAlpha: 0, meshAlpha: 1 };
  const t = (vehiclePx - VEHICLE_FAR_FULL_PX) / (VEHICLE_NEAR_FULL_PX - VEHICLE_FAR_FULL_PX);
  const s = t * t * (3 - 2 * t);
  return { dotAlpha: 1 - s, meshAlpha: s };
}

export function roadDotGroup(mode: string | undefined, id: string): GroupColorKey {
  if (mode === "van") return "gold";
  if (mode === "taxi") return "green";
  return id.charCodeAt(id.length - 1) % 2 === 0 ? "coral" : "blue";
}

export const MAX_VEHICLE_DOTS = 24;

export function hashId(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Projects far rider dots along the cabin of a non-road transit vehicle (bus, tram, train). */
export function emitVehicleRiderDots(
  vehicle: TrafficPose,
  vx: number,
  vy: number,
  vz: number,
  scale: number,
  namedGroups: ReadonlyMap<string, GroupColorKey>,
  groupCycle: readonly GroupColorKey[],
  selectedId: string | null | undefined,
  underRoofOnly: boolean,
  emit: (x: number, y: number, z: number, group: GroupColorKey, named: boolean, selected: boolean) => void,
): void {
  const riders: string[] = [];
  if (typeof vehicle.driver === "string" && vehicle.driver) riders.push(vehicle.driver);
  // Only the first MAX_VEHICLE_DOTS riders are drawn, and a full train lists hundreds.
  if (Array.isArray(vehicle.passengers)) for (const r of vehicle.passengers) {
    if (riders.length >= MAX_VEHICLE_DOTS) break;
    if (typeof r === "string" && r && !riders.includes(r)) riders.push(r);
  }
  const reported = typeof vehicle.riderCount === "number" && Number.isFinite(vehicle.riderCount) ? Math.round(vehicle.riderCount)
    : typeof vehicle.crowdRiders === "number" && Number.isFinite(vehicle.crowdRiders) ? Math.round(vehicle.crowdRiders) : 0;
  const totalRiders = Math.min(MAX_VEHICLE_DOTS, Math.max(riders.length, reported));
  if (totalRiders <= 0) return;
  const vScale = typeof vehicle.scale === "number" && vehicle.scale > 0 ? vehicle.scale : scale;
  const halfLen = vehicleCabinHalfLength(vehicle.mode) * vScale;
  const heading = typeof vehicle.heading === "number" && Number.isFinite(vehicle.heading) ? vehicle.heading : 0;
  const cos = Math.cos(heading), sin = Math.sin(heading), riderY = vy + 0.95 * vScale;
  for (let i = 0; i < totalRiders; i++) {
    const riderId = riders[i], named = riderId !== undefined && !riderId.includes(".");
    if (underRoofOnly && !named) continue; // Under a roof: only the people a map marks show through it.
    const group = riderId !== undefined ? walkerGroupColor(riderId, namedGroups) : (groupCycle[i % groupCycle.length] ?? "coral");
    const along = totalRiders === 1 ? 0 : ((i / (totalRiders - 1)) * 2 - 1) * halfLen;
    const across = totalRiders > 2 ? (i % 2 === 0 ? 0.22 : -0.22) * vScale : 0;
    emit(vx + cos * along - sin * across, riderY, vz + sin * along + cos * across, group, named, riderId === selectedId);
  }
}
