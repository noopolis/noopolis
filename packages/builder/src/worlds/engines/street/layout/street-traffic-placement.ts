// Session-driven road traffic placement for the street view: builds signal and parking tables
// directly from the live session's `trafficSignals` and `trafficPlaces` (1:1 IDs, positions,
// and phases), emits real parked vehicles only when the session reports them, and enforces
// lane vehicle spacing without synthetic single-segment fill cars.
import { ROAD_Y } from "./city-map-levels.ts";
import type { SessionTrafficPlaceMeta, SessionTrafficSignalMeta } from "./city-traffic-lower.ts";

export type SignalPhase = "green" | "amber" | "red";

export interface RoadTrafficPose {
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
}

export interface SessionTrafficInput {
  readonly driveSide?: "left" | "right" | undefined;
  readonly signals?: readonly SessionTrafficSignalMeta[] | undefined;
  readonly places?: Readonly<Record<string, SessionTrafficPlaceMeta>> | undefined;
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
}

const AMBER_TICKS = 1;
const ROAD_MODES = new Set(["car", "drive", "van", "taxi"]);

/** Computes a cyclic signal's live green / amber / red phase from the current tick. */
export function signalPhaseAt(signal: Pick<ViewSignalSpec, "cycleTicks" | "openTicks" | "offsetTicks">, tick: number): SignalPhase {
  const cycle = Math.max(2, signal.cycleTicks);
  const phase = ((Math.floor(tick) + signal.offsetTicks) % cycle + cycle) % cycle;
  if (phase < Math.max(1, signal.openTicks - AMBER_TICKS)) return "green";
  if (phase < signal.openTicks) return "amber";
  return "red";
}

/** Right-hand (or Tokyo left-hand) lateral lane offset vector in world XZ for a heading. */
export function laneOffsetXZ(heading: number, driveSide: "left" | "right", scale: number): readonly [number, number] {
  const side = driveSide === "left" ? -1 : 1;
  const offset = 0.56 * scale * side;
  return [-Math.sin(heading) * offset, Math.cos(heading) * offset];
}

/** Nominal world length of a drawn road vehicle at unit scale. */
export function roadVehicleLength(mode: string | undefined, scale = 1): number {
  if (mode === "van") return 2.86 * scale;
  if (mode === "taxi") return 2.38 * scale;
  return 2.34 * scale;
}

/**
 * Builds the view's road-traffic table directly from the compiled session's `trafficSignals` and
 * `trafficPlaces` metadata (< 1 ms, exact 1:1 IDs, coordinates, curb poles, and signal phases).
 */
export function buildSessionRoadTraffic(meta: SessionTrafficInput | null | undefined): ViewRoadTraffic | null {
  if (!meta) return null;
  const rawSignals = meta.signals ?? [];
  const rawPlaces = meta.places ? Object.values(meta.places) : [];
  if (!rawSignals.length && !rawPlaces.length) return null;
  const driveSide: "left" | "right" = meta.driveSide === "left" ? "left" : "right";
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
  return { driveSide, signals, places };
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
    out.push({
      id: `signal/${sig.id}`,
      mode: "signal",
      vehicleModel: `signal-${signalPhaseAt(sig, renderTick)}`,
      at: [sx, sy, sz],
      heading: sig.heading,
      scale,
    });
  }
  return out;
}

/**
 * Emits visible parked cars, vans, and taxis strictly from session counts (`parkedAt` and resting
 * fleet counts at `depot` / `taxi_rank` places). Draws zero vehicles when the session reports none.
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
      for (let k = 0; k < count && slot < place.spots.length; k++) {
        const spot = place.spots[slot++]!;
        const id = `parked/${place.id}/${mode}/${k}`;
        out.push({
          id, vehicleId: id, mode, at: [spot[0], spot[1], spot[2]], heading: spot[3],
          scale, parked: true, parkingPlace: place.id, architecture,
        });
      }
    }
  }
  return out;
}

/**
 * Prevents same-lane overlap between moving road vehicles during sub-tick interpolation by holding
 * trailing vehicles at least one full vehicle length behind the vehicle ahead on the same lane.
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
  for (let pass = 0; pass < 3 && roadIndices.length > 1; pass++) {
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
        if (Math.cos(ha - hb) < 0.7) continue;
        const dx = atB[0]! - atA[0]!, dz = atB[2]! - atA[2]!;
        const along = dx * ca + dz * sa;
        const across = Math.abs(-dx * sa + dz * ca);
        if (across > 0.9 * scale) continue;
        const minGap = Math.max(lenA, roadVehicleLength(pb.mode, pb.scale ?? scale)) * 1.1;
        if (Math.abs(along) >= minGap) continue;
        // Push the trailing vehicle backward along the lane heading so vehicles never clip.
        const deficit = minGap - Math.abs(along) + 0.05 * scale;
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
      }
    }
    if (!moved) break;
  }
  return out;
}

/** Appends session-driven visible signals and real parked vehicles to `base` with lane spacing. */
export function appendRoadTrafficPoses<T extends RoadTrafficPose>(
  view: ViewRoadTraffic,
  base: readonly T[],
  snapshot: RoadTrafficSnapshot,
  bounds: readonly [number, number, number, number],
  renderTick: number,
  scale: number,
  architecture: string,
): (T | RoadTrafficPose)[] {
  const spaced = enforceRoadSpacing(base, scale);
  const signals = visibleSignalPoses(view, bounds, renderTick, scale);
  const parked = visibleParkedPoses(view, snapshot, bounds, scale, architecture);
  return signals.length || parked.length ? [...spaced, ...parked, ...signals] : spaced;
}
