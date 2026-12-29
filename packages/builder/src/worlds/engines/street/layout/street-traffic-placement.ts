// Session-driven road traffic placement for the street view: builds signal, parking, and directed
// road-route tables directly from the live session's metadata (1:1 IDs, positions, and phases),
// draws unrecorded cohort drivers strictly from `flows.byProfile`, emits real parked vehicles only
// when the session reports them, and enforces non-overlapping spacing on both moving and parked poses.
import { ROAD_Y } from "./city-map-levels.ts";
import { metres, roadVehicleSize } from "../../../shared/layout/index.ts";
import type { SessionTrafficPlaceMeta, SessionTrafficRoadMeta, SessionTrafficSignalMeta } from "./city-traffic-lower.ts";
import { buildLaneOffsetLookup } from "./street-road-trail.ts";
import {
  buildRoadRoutes, laneOffsetXZ, signalControlledDistance, signalPhaseAt, visibleFlowVehicles,
  type RoadSignalPhase, type ThroughDrive, type ViewRoadRoute,
} from "./street-traffic-routes.ts";

export { laneOffsetXZ, signalControlledDistance, signalPhaseAt };
export { roadClock } from "./street-road-clock.ts";
import type { RoadDrivers } from "./street-car-following.ts";
export type SignalPhase = RoadSignalPhase;
export type { ViewRoadRoute };

export let accidentView: typeof import("./street-accident-scene.ts") | undefined;
let loading: Promise<void> | undefined;

/** Request the playback code during the approach. A paused view also redraws when it arrives. */
export function prepareAccidentView(count: number | undefined, guests: Promise<void> | null): Promise<void> | null {
  if (!count || accidentView) return guests;
  loading ??= import("./street-accident-scene.ts").then(module => { accidentView = module; });
  return guests ? Promise.all([guests, loading]).then(() => {}) : loading;
}

export interface RoadTrafficPose {
  tow?: readonly [number, number];
  damage?: import("../../../shared/layout/index.ts").CrashAppearance;
  response?: { model: string; siren: boolean; flash: "port" | "starboard" | null };
  id?: string | undefined;
  vehicleId?: unknown;
  mode?: string | undefined;
  vehicleModel?: string | undefined;
  at?: readonly number[] | undefined;
  heading?: number | undefined;
  scale?: number | undefined;
  moving?: boolean | undefined;
  waiting?: unknown;
  parked?: boolean | undefined;
  offstage?: boolean | undefined;
  parkingPlace?: unknown;
  navigation?: unknown;
  architecture?: string | undefined;
}

export interface RoadTrafficSnapshot {
  readonly crowdAt?: Readonly<Record<string, number>> | undefined;
  readonly parkedAt?: Readonly<Record<string, Readonly<Record<string, number>>>> | undefined;
  readonly flowsByProfile?: Readonly<Record<string, number>> | undefined;
  readonly seed?: string | undefined;
  /** The road clock's seconds per tick, which the flow vehicles' braking and launching are timed in. */
  readonly tickSeconds?: number | undefined;
  readonly through?: ThroughDrive | undefined;
  readonly drivers?: RoadDrivers | undefined;
}

export interface SessionTrafficInput {
  readonly driveSide?: "left" | "right" | undefined;
  readonly signals?: readonly SessionTrafficSignalMeta[] | undefined;
  readonly places?: Readonly<Record<string, SessionTrafficPlaceMeta>> | undefined;
  readonly road?: SessionTrafficRoadMeta | undefined;
}

export interface ViewSignalSpec {
  readonly id: string;
  readonly at: readonly [number, number, number];
  readonly poleAt: readonly [number, number, number];
  readonly heading: number;
  readonly cycleTicks: number;
  readonly openTicks: number;
  readonly offsetTicks: number;
}

export interface ViewParkedPlace {
  readonly id: string;
  readonly kind: "garage" | "surface" | "street" | "depot" | "taxi_rank";
  readonly at: readonly [number, number];
  readonly spots: readonly (readonly [number, number, number, number])[];
}

export interface ViewRoadTraffic {
  readonly driveSide: "left" | "right";
  readonly signals: readonly ViewSignalSpec[];
  readonly places: readonly ViewParkedPlace[];
  readonly routes: readonly ViewRoadRoute[];
  readonly totalRouteLength: number;
  readonly laneOffsetAt?: (x: number, z: number, heading: number, fallbackScale: number) => number;
}

const ROAD_MODES = new Set(["car", "drive", "van", "taxi"]);

/** Nominal world length of a drawn road vehicle at unit scale. */
export function roadVehicleLength(mode: string | undefined, scale = 1): number {
  return metres(roadVehicleSize(mode).length) * scale;
}

/**
 * Builds the view's road-traffic table directly from the compiled session's `trafficSignals`,
 * `trafficPlaces`, and `trafficRoad` metadata (< 5 ms, exact 1:1 IDs, curb poles, and phases).
 */
export function buildSessionRoadTraffic(meta: SessionTrafficInput | null | undefined): ViewRoadTraffic | null {
  if (!meta) return null;
  const driveSide: "left" | "right" = meta.driveSide === "left" ? "left" : "right";
  const rawSignals = meta.signals ?? [];
  const rawPlaces = meta.places ? Object.values(meta.places) : [];
  const { routes, totalLength } = buildRoadRoutes(meta.road, driveSide);
  if (!rawSignals.length && !rawPlaces.length && !routes.length) return null;
  const side = driveSide === "left" ? -1 : 1;
  const signals: ViewSignalSpec[] = rawSignals.map((sig) => {
    const poleAt: readonly [number, number, number] = sig.poleAt
      ? [sig.poleAt[0], sig.poleAt[1], sig.poleAt[2]]
      : [sig.at[0] - Math.sin(sig.heading) * 2.4 * side, sig.at[1], sig.at[2] + Math.cos(sig.heading) * 2.4 * side];
    return {
      id: sig.id,
      at: [sig.at[0], sig.at[1], sig.at[2]],
      poleAt,
      heading: sig.heading,
      cycleTicks: sig.cycleTicks,
      openTicks: sig.openTicks,
      offsetTicks: sig.offsetTicks,
    };
  });
  const places: ViewParkedPlace[] = rawPlaces.map((place) => ({
    id: place.id,
    kind: place.kind,
    at: [place.at[0], place.at[2]],
    spots: place.spots.map((s) => [s[0], s[1] ?? ROAD_Y, s[2], s[3]] as const),
  }));
  const laneOffsetAt = buildLaneOffsetLookup(meta.road);
  return { driveSide, signals, places, routes, totalRouteLength: totalLength, ...(laneOffsetAt ? { laneOffsetAt } : {}) };
}

/** Emits live traffic signal lamp poses inside the visible ground bounds directly from session signals. */
export function visibleSignalPoses(
  view: ViewRoadTraffic,
  bounds: readonly [number, number, number, number],
  renderTick: number,
  scale: number,
): RoadTrafficPose[] {
  const [minX, maxX, minZ, maxZ] = bounds;
  const out: RoadTrafficPose[] = [];
  for (const sig of view.signals) {
    const [sx, sy, sz] = sig.poleAt;
    if (sx < minX || sx > maxX || sz < minZ || sz > maxZ) continue;
    // The signal cantilever arm extends along local -Z; orient heading so it always reaches toward the lanes
    // for both right-hand and left-hand drive sides (and opposite-curb fallback poles).
    const toLaneLocalZ = -Math.sin(sig.heading) * (sig.at[0] - sx) + Math.cos(sig.heading) * (sig.at[2] - sz);
    const heading = toLaneLocalZ > 0 ? sig.heading + Math.PI : sig.heading;
    out.push({
      id: `signal/${sig.id}`,
      mode: "signal",
      vehicleModel: `signal-${signalPhaseAt(sig, renderTick)}`,
      at: [sx, sy, sz],
      heading,
      scale,
    });
  }
  return out;
}

/**
 * Emits visible parked cars, vans, and taxis strictly from session counts (`parkedAt` and resting
 * fleet counts at `depot` / `taxi_rank` places), enforcing non-overlapping spacing across all places.
 */
export function visibleParkedPoses(
  view: ViewRoadTraffic,
  snapshot: RoadTrafficSnapshot,
  bounds: readonly [number, number, number, number],
  scale: number,
  architecture: string,
): RoadTrafficPose[] {
  const [minX, maxX, minZ, maxZ] = bounds;
  const out: RoadTrafficPose[] = [];
  const placed: [x: number, z: number, len: number][] = [];
  const fitsParked = (x: number, z: number, len: number): boolean => {
    for (const [px, pz, pLen] of placed) {
      const minGap = Math.max(len, pLen) * 1.02;
      const dx = x - px, dz = z - pz;
      if (dx * dx + dz * dz < minGap * minGap) return false;
    }
    return true;
  };
  for (const place of view.places) {
    if (!place.spots.length) continue;
    const [px, pz] = place.at;
    if (px < minX - 10 || px > maxX + 10 || pz < minZ - 10 || pz > maxZ + 10) continue;
    const liveParked = snapshot.parkedAt?.[place.id];
    const crowdHere = Math.max(0, Math.round(snapshot.crowdAt?.[place.id] ?? 0));
    const counts: [mode: "car" | "van" | "taxi", n: number][] = [];
    if (place.kind === "depot") {
      const n = Math.max(0, Math.round(liveParked?.["van"] ?? 0)) + crowdHere;
      if (n > 0) counts.push(["van", n]);
      const extraCar = Math.max(0, Math.round(liveParked?.["car"] ?? 0));
      if (extraCar > 0) counts.push(["car", extraCar]);
    } else if (place.kind === "taxi_rank") {
      const n = Math.max(0, Math.round(liveParked?.["taxi"] ?? 0)) + crowdHere;
      if (n > 0) counts.push(["taxi", n]);
      const extraCar = Math.max(0, Math.round(liveParked?.["car"] ?? 0));
      if (extraCar > 0) counts.push(["car", extraCar]);
    } else if (liveParked) {
      for (const mode of ["car", "van", "taxi"] as const) {
        const n = Math.max(0, Math.round(liveParked[mode] ?? 0));
        if (n > 0) counts.push([mode, n]);
      }
    }
    let slot = 0;
    for (const [mode, count] of counts) {
      const len = roadVehicleLength(mode, scale);
      let emitted = 0;
      while (emitted < count && slot < place.spots.length) {
        const spot = place.spots[slot++]!;
        if (!fitsParked(spot[0], spot[2], len)) continue;
        placed.push([spot[0], spot[2], len]);
        const id = `parked/${place.id}/${mode}/${emitted}`;
        out.push({
          id, vehicleId: id, mode, at: [spot[0], spot[1], spot[2]], heading: spot[3],
          scale, parked: true, parkingPlace: place.id, architecture,
        });
        emitted++;
      }
    }
  }
  return out;
}

/**
 * Prevents same-lane and near-junction overlap between moving road vehicles by holding trailing
 * vehicles at least one full vehicle length behind the vehicle ahead.
 */
export function enforceRoadSpacing<T extends RoadTrafficPose>(poses: readonly T[], scale: number): T[] {
  const out = poses.map((p) => (p.at ? { ...p, at: [...p.at] } : p));
  const roadIndices: number[] = [];
  for (let i = 0; i < out.length; i++) {
    const p = out[i]!;
    if (!p.parked && !p.offstage && p.mode && ROAD_MODES.has(p.mode) && p.at && p.at.length >= 3) {
      roadIndices.push(i);
    }
  }
  for (let pass = 0; pass < 4 && roadIndices.length > 1; pass++) {
    let moved = false;
    for (let a = 0; a < roadIndices.length; a++) {
      const pa = out[roadIndices[a]!]!;
      const atA = pa.at as number[];
      const ha = pa.heading ?? 0;
      const ca = Math.cos(ha), sa = Math.sin(ha);
      const lenA = roadVehicleLength(pa.mode, pa.scale ?? scale);
      for (let b = a + 1; b < roadIndices.length; b++) {
        const pb = out[roadIndices[b]!]!;
        const atB = pb.at as number[];
        const hb = pb.heading ?? 0;
        const cosH = Math.cos(ha - hb);
        const dx = atB[0]! - atA[0]!, dz = atB[2]! - atA[2]!;
        const maxLen = Math.max(lenA, roadVehicleLength(pb.mode, pb.scale ?? scale));
        if (cosH >= 0.7) {
          const along = dx * ca + dz * sa;
          const across = Math.abs(-dx * sa + dz * ca);
          if (across > 0.9 * scale) continue;
          const minGap = maxLen * 1.1;
          if (Math.abs(along) >= minGap) continue;
          const deficit = minGap - Math.abs(along) + 0.06 * scale;
          if (along >= 0) {
            atA[0] = atA[0]! - ca * deficit;
            atA[2] = atA[2]! - sa * deficit;
            pa.waiting = true;
            pa.moving = false;
          } else {
            atB[0] = atB[0]! - ca * deficit;
            atB[2] = atB[2]! - sa * deficit;
            pb.waiting = true;
            pb.moving = false;
          }
          moved = true;
        } else if (cosH > -0.7) {
          // Cross-street junction clearance: hold the second vehicle back before the intersection box.
          const dist = Math.hypot(dx, dz);
          const minCross = maxLen * 0.95;
          if (dist >= minCross) continue;
          const cb = Math.cos(hb), sb = Math.sin(hb);
          const push = minCross - dist + 0.08 * scale;
          atB[0] = atB[0]! - cb * push;
          atB[2] = atB[2]! - sb * push;
          pb.waiting = true;
          pb.moving = false;
          moved = true;
        }
      }
    }
    if (!moved) break;
  }
  return out;
}

/**
 * Appends session-driven unrecorded cohort vehicles (`flows.byProfile` minus recorded moving),
 * visible signals, and non-overlapping parked vehicles to `base` with lane spacing.
 */
export function appendRoadTrafficPoses<T extends RoadTrafficPose>(
  view: ViewRoadTraffic,
  base: readonly T[],
  snapshot: RoadTrafficSnapshot,
  bounds: readonly [number, number, number, number],
  renderTick: number,
  scale: number,
  architecture: string,
): (T | RoadTrafficPose)[] {
  const recordedByMode: Record<string, number> = { car: 0, van: 0, taxi: 0 };
  for (const p of base) {
    if (p.parked || p.offstage || !p.mode) continue;
    const key = p.mode === "drive" ? "car" : p.mode;
    if (key in recordedByMode) recordedByMode[key]!++;
  }
  const drive = snapshot.through, road = drive?.flow.road;
  const scene = drive && road?.accidents.length ? accidentView?.accidentScene(view, road, drive.tick, drive.pace * (snapshot.tickSeconds ?? 1), scale) : undefined;
  const parked = visibleParkedPoses(view, snapshot, bounds, scale, architecture);
  // Keep recorded moving vehicles at their exact simulated poses (never pushed backwards into buildings),
  // and place each unrecorded flow vehicle at the first non-overlapping slot along its road route.
  const recordedMoving = base.filter(
    (p) => !p.parked && !p.offstage && p.mode && ROAD_MODES.has(p.mode) && p.at && p.at.length >= 3,
  );
  const conflictsWith = (
    ax: number, az: number, ha: number, lenA: number,
    bx: number, bz: number, hb: number, lenB: number,
  ): boolean => {
    const dx = bx - ax, dz = bz - az;
    const maxLen = Math.max(lenA, lenB);
    const cosH = Math.cos(ha - hb);
    if (cosH >= 0.7) {
      const ca = Math.cos(ha), sa = Math.sin(ha);
      const along = Math.abs(dx * ca + dz * sa);
      const across = Math.abs(-dx * sa + dz * ca);
      return across <= 0.9 * scale && along < maxLen * 1.15;
    }
    if (cosH > -0.7) return dx * dx + dz * dz < (maxLen * 0.98) ** 2;
    return false;
  };
  // Every vehicle a flow vehicle could touch sits in a grid of cells as wide as the farthest reach, so a candidate
  // tests only the 3 by 3 cells around it. Which vehicles conflict is unchanged.
  interface Held { x: number; z: number; heading: number; len: number; parked: boolean }
  const held: Held[] = [];
  if (scene) for (const p of scene.poses) {
    const x = p.at![0]!, z = p.at![2]!, heading = p.heading!, len = roadVehicleLength(p.mode, scale);
    held.push({ x, z, heading, len, parked: true });
    snapshot.drivers?.block(x, z, heading, len);
  }
  for (const pk of parked) if (pk.at) held.push({ x: pk.at[0]!, z: pk.at[2]!, heading: 0, len: roadVehicleLength(pk.mode, scale), parked: true });
  for (const rec of recordedMoving) {
    held.push({ x: rec.at![0]!, z: rec.at![2]!, heading: rec.heading ?? 0, len: roadVehicleLength(rec.mode, rec.scale ?? scale), parked: false });
  }
  let longest = roadVehicleLength("van", scale);
  for (const h of held) longest = Math.max(longest, h.len);
  const cell = Math.max(1e-3, Math.hypot(longest * 1.15, 0.9 * scale));
  const grid = new Map<number, Held[]>();
  const cellKey = (ix: number, iz: number): number => ix * 0x100000 + iz;
  const hold = (h: Held): void => {
    const key = cellKey(Math.floor(h.x / cell), Math.floor(h.z / cell));
    const list = grid.get(key);
    if (list) list.push(h);
    else grid.set(key, [h]);
  };
  for (const h of held) hold(h);
  const acceptFlow = (x: number, z: number, heading: number, mode: "car" | "van" | "taxi"): boolean => {
    const lenF = roadVehicleLength(mode, scale);
    const ix = Math.floor(x / cell), iz = Math.floor(z / cell);
    for (let gx = ix - 1; gx <= ix + 1; gx++) for (let gz = iz - 1; gz <= iz + 1; gz++) {
      const list = grid.get(cellKey(gx, gz));
      if (!list) continue;
      for (const h of list) {
        if (h.parked) {
          const minGap = Math.max(lenF, h.len) * 0.95;
          const dx = x - h.x, dz = z - h.z;
          if (dx * dx + dz * dz < minGap * minGap) return false;
        } else if (conflictsWith(x, z, heading, lenF, h.x, h.z, h.heading, h.len)) return false;
      }
    }
    hold({ x, z, heading, len: lenF, parked: false });
    return true;
  };
  const flows = visibleFlowVehicles(
    view.routes, view.totalRouteLength, view.signals, view.driveSide,
    snapshot.flowsByProfile, recordedByMode, bounds, renderTick, scale, architecture, road?.seed ?? snapshot.seed ?? "noopolis",
    acceptFlow, snapshot.tickSeconds, snapshot.through, snapshot.drivers, scene?.reserved,
  );
  const signals = visibleSignalPoses(view, bounds, renderTick, scale);
  if (scene) {
    const visible = scene.poses.filter(p => p.at![0]! >= bounds[0] && p.at![0]! <= bounds[1] && p.at![2]! >= bounds[2] && p.at![2]! <= bounds[3]);
    const free = (p: RoadTrafficPose) => !p.at || !scene.poses.some(q => Math.hypot(p.at![0]! - q.at![0]!, p.at![2]! - q.at![2]!) < (roadVehicleLength(p.mode, scale) + roadVehicleLength(q.mode, scale)) / 2);
    return [...base.filter(p => !p.mode || !ROAD_MODES.has(p.mode) || free(p)), ...visible, ...flows.filter(free), ...parked.filter(free), ...signals];
  }
  return signals.length || parked.length || flows.length ? [...base, ...flows, ...parked, ...signals] : base as (T | RoadTrafficPose)[];
}
