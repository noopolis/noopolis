// How the street view draws road vehicles as dots from afar: cabin lengths, the dot-to-mesh fade and dot colours.
import type { GroupColorKey } from "../../../shared/layout/index.ts";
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

/** Who is named aboard, the driver first. Only the first MAX_VEHICLE_DOTS are drawn, and a full train lists hundreds. */
export function namedRiders({ driver, passengers }: TrafficPose): readonly string[] {
  const riders: string[] = typeof driver === "string" && driver ? [driver] : [];
  if (Array.isArray(passengers)) for (const r of passengers) {
    if (riders.length >= MAX_VEHICLE_DOTS) break;
    if (typeof r === "string" && r && !riders.includes(r)) riders.push(r);
  }
  return riders;
}

/** How many riders draw as dots: the most of the named and the reported ones. */
export function ridersShown({ riderCount, crowdRiders }: TrafficPose, named: number): number {
  const reported = [riderCount, crowdRiders].find((n): n is number => typeof n === "number" && Number.isFinite(n)) ?? 0;
  return Math.min(MAX_VEHICLE_DOTS, Math.max(named, Math.round(reported)));
}
