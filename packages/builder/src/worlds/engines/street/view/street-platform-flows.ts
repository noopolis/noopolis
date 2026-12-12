// Riders stepping off a train stopped at a platform, and others stepping on, drawn from the counts the live
// frame keeps per vehicle at its stop. They walk on the mapped platform beside the train, never on its tracks.
import { inFootprint } from "../../../shared/layout/index.ts";
import type { TrafficPose } from "../../../shared/three/index.ts";
import type { StreetPose } from "../three/street-movement.ts";
import { cityMapFor } from "../layout/city-map-crop.ts";
import { cityMapLoaded, type MapCover } from "../layout/city-map-data.ts";
import { PLATFORM_OVER_TRACK } from "../layout/city-map-levels.ts";
import { drawScale, type StreetScene } from "../layout/street-scene.ts";
import { fleetDoors } from "./street-transit-consists.ts";

/** How many riders each way one stopped train draws at most. */
export const MAX_PLATFORM_FLOW = 10;
const CAR_HALF_LENGTH = 2.4;
// Ticks a rider takes to step off and walk to the platform's way out, and the spread of their start. The train
// stopped during the tick before its riders were counted, so its doors have been open for LEAD_TICKS by then.
const STEP_TICKS = 1.1, SPREAD_TICKS = 0.8, LEAD_TICKS = 0.6;

export interface PlatformSide { readonly edge: number; readonly depth: number; readonly sign: 1 | -1 }

type Platforms = readonly MapCover[];
type FlowVehicle = TrafficPose & { alighting?: number; boarding?: number; dwellSince?: number; stop?: string;
  platformRiders?: { alighting: readonly string[]; boarding: readonly string[] } };

const onPlatform = (platforms: Platforms, x: number, z: number): boolean =>
  platforms.some(({ box: [l, r, n, f], rings }) => x >= l && x <= r && z >= n && z <= f && inFootprint([x, z], rings));

/** The nearer platform edge across from a stopped train's middle, and how far the platform runs from there. */
export function platformSide(platforms: Platforms, x: number, z: number, heading: number): PlatformSide | undefined {
  const nx = -Math.sin(heading), nz = Math.cos(heading);
  let best: PlatformSide | undefined;
  for (const sign of [1, -1] as const) {
    let edge = -1, end = -1;
    for (let s = 0.5; s <= 4.5; s += 0.05) {
      const inside = onPlatform(platforms, x + nx * s * sign, z + nz * s * sign);
      if (inside && edge < 0) edge = s;
      if (edge >= 0) { if (!inside) break; end = s; }
    }
    if (edge >= 0 && (!best || edge < best.edge)) best = { edge, depth: end - edge, sign };
  }
  return best;
}

const fraction = (value: number): number => Math.min(1, Math.max(0, value));

/**
 * Walkers for every stopped train with riders getting off or on: those getting off leave the doors, cross to the
 * middle of the platform and walk toward `exit`; those getting on come from there to the doors. Each pose is kept
 * only while it stands on the platform.
 */
export function platformFlowWalkers(vehicles: readonly TrafficPose[], platforms: Platforms, renderTick: number,
  scale: number, sides: Map<string, PlatformSide | null>, exit?: (x: number, z: number) => readonly number[] | undefined,
  doorsOf?: (vehicle: TrafficPose) => readonly number[] | undefined, recordedOnly = false): StreetPose[] {
  const walkers: StreetPose[] = [];
  if (!platforms.length) return walkers;
  for (const vehicle of vehicles) {
    const { at, heading = 0, id } = vehicle;
    const off = Number((vehicle as FlowVehicle).alighting ?? 0), on = Number((vehicle as FlowVehicle).boarding ?? 0), since = Number((vehicle as FlowVehicle).dwellSince);
    if (!at || typeof id !== "string" || !(off + on > 0) || !Number.isFinite(since)) continue;
    const key = `${id}@${String((vehicle as FlowVehicle).stop)}`;
    let side = sides.get(key);
    if (side === undefined) sides.set(key, side = platformSide(platforms, at[0]!, at[2]!, heading) ?? null);
    if (!side) continue;
    const dx = Math.cos(heading), dz = Math.sin(heading), nx = -dz * side.sign, nz = dx * side.sign;
    const doors = doorsOf?.(vehicle), half = doors ? Math.max(...doors.map(Math.abs)) : CAR_HALF_LENGTH * (vehicle.scale ?? scale);
    const y = at[1]! + PLATFORM_OVER_TRACK;
    const way = exit?.(at[0]!, at[2]!);
    const exitAlong = way ? Math.max(-half, Math.min(half, (way[0]! - at[0]!) * dx + (way[2]! - at[2]!) * dz)) : 0;
    // Riders off walk out nearer the edge; riders on wait further back, clear of them.
    const lanes = { off: side.edge + Math.min(side.depth * 0.4, 0.9), on: side.edge + Math.min(side.depth * 0.75, 1.6) }, t = renderTick - since;
    const place = (along: number, across: number, rider: string, toward: number, moving: boolean, child: boolean): void => {
      const x = at[0]! + dx * along + nx * across, z = at[2]! + dz * along + nz * across;
      if (!onPlatform(platforms, x, z)) return;
      walkers.push({ id: rider, mode: "walk", at: [x, y, z], heading: toward, moving, stride: moving ? 0.55 : 0, scale, child, platformFlow: true });
    };
    // Riders getting off cross from their door to the lane, then walk along it to the way out; riders getting on
    // wait in the lane across from a door and cross to it.
    const ride = (count: number, kind: "off" | "on"): void => {
      const ids = (vehicle as FlowVehicle).platformRiders?.[kind === "off" ? "alighting" : "boarding"];
      const n = Math.min(MAX_PLATFORM_FLOW, ids?.length ?? (recordedOnly ? 0 : Math.round(count)));
      for (let i = 0; i < n; i++) {
        const door = doors ? doors[(i * 3) % doors.length]! : ((i % 5) / 4 * 2 - 1) * half * 0.85, jitter = ((i * 7) % 5 - 2) * 0.18 * scale;
        const p = fraction((t + LEAD_TICKS - (i / n) * SPREAD_TICKS) / STEP_TICKS);
        if (p >= 1 || (kind === "off" && p <= 0)) continue;
        const cross = kind === "off" ? fraction(p * 3) : 1 - p, run = kind === "off" ? fraction((p - 1 / 3) * 1.5) : 0;
        const target = kind === "off" ? exitAlong + jitter : door + jitter;
        const along = door + (target - door) * run, across = side.edge + 0.05 + (lanes[kind] - side.edge - 0.05) * cross;
        const facing = kind === "off" && cross >= 1 ? Math.atan2(dz, dx) + (target >= door ? 0 : Math.PI)
          : Math.atan2(nz, nx) + (kind === "off" ? 0 : Math.PI);
        place(along, across, ids?.[i] ?? `${id}.${kind}.${i}`, facing, p > 0, i % 9 === 4);
      }
    };
    ride(off, "off");
    ride(on, "on");
  }
  return walkers;
}

/** Adds the riders stepping off and on stopped trains to a frame's walkers, once the city's map has loaded. */
export function createPlatformFlows(city: Pick<StreetScene, "mapCity" | "mapArea" | "transit" | "residentScale" | "bodyScale">):
  (walkers: StreetPose[], vehicles: readonly TrafficPose[], renderTick: number, recordedOnly: boolean) => StreetPose[] {
  let platforms: Platforms | undefined;
  const sides = new Map<string, PlatformSide | null>(), hubs = [...(city.transit?.hubs?.values() ?? [])];
  const exit = (x: number, z: number): readonly number[] | undefined => {
    let best: readonly number[] | undefined, gap = 40;
    for (const { at } of hubs) { const d = Math.hypot(at[0]! - x, at[2]! - z); if (d < gap) { gap = d; best = at; } }
    return best;
  };
  return (walkers, vehicles, renderTick, recordedOnly) => {
    if (!vehicles.some((vehicle) => Number((vehicle as FlowVehicle).alighting ?? 0) + Number((vehicle as FlowVehicle).boarding ?? 0) > 0)) return walkers;
    if (!platforms && city.mapCity && cityMapLoaded(city.mapCity)) platforms = cityMapFor(city.mapCity, city.mapArea).cover.filter((c) => c.kind === "platform");
    const flows = platformFlowWalkers(vehicles, platforms ?? [], renderTick, drawScale(city), sides, exit,
      (vehicle) => fleetDoors(vehicle, city.mapCity), recordedOnly);
    if (!flows.length) return walkers;
    const riders = new Set(flows.map(flow => flow.id));
    return [...walkers.filter(walker => !riders.has(walker.id)), ...flows];
  };
}
