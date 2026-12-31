// Session-driven road traffic placement for the street view: builds signal, parking, and directed
// road-route tables directly from the live session's metadata (1:1 IDs, positions, and phases),
// draws unrecorded cohort drivers strictly from `flows.byProfile`, emits real parked vehicles only
// when the session reports them, and enforces non-overlapping spacing on both moving and parked poses.
import { worldUnitsPerMeter } from "@noopolis/model";
import { RESIDENT_SCALE, ROAD_Y } from "./city-map-levels.ts";
import { metres, roadVehicleSize, VEHICLE_SIZES } from "../../../shared/layout/index.ts";
import type { SessionTrafficPlaceMeta, SessionTrafficRoadMeta, SessionTrafficSignalMeta } from "./city-traffic-lower.ts";
import { placeRiders } from "./street-cycle-riders.ts";
import { buildLaneOffsetLookup } from "./street-road-trail.ts";
import { buildRoadRoom } from "./street-road-room.ts";
import { SIM_STEP, type RoadDrivers } from "./street-car-following.ts";
import { readBusLines } from "./street-bus-lines.ts";
import { prepareRoadTransit } from "./street-bus-traffic.ts";
import { CROWD_CLOCK_SECONDS } from "./street-walk-pace.ts";
import {
  buildLegacyRoadRoutes, buildRoadRoutes, laneOffsetXZ, signalControlledDistance, signalPhaseAt, visibleFlowVehicles,
  type FlowWarmUp, type RoadSignalPhase, type ThroughDrive, type ViewRoadRoute,
} from "./street-traffic-routes.ts";

export { laneOffsetXZ, signalControlledDistance, signalPhaseAt };
export { roadClock } from "./street-road-clock.ts";
export type { RoadSignalPhase as SignalPhase, ViewRoadRoute };
export type { RoadTrafficPose, ViewParkedPlace, ViewRoadTraffic, ViewSignalSpec } from "./street-traffic-types.ts";
import type { RoadTrafficPose, ViewParkedPlace, ViewRoadTraffic, ViewSignalSpec } from "./street-traffic-types.ts";

export let accidentView: typeof import("./street-accident-scene.ts") | undefined;
let loading: Promise<void> | undefined;

/** Request the playback code during the approach. A paused view also redraws when it arrives. */
export function prepareAccidentView(count: number | undefined, guests: Promise<void> | null): Promise<void> | null {
  if (!count || accidentView) return guests;
  loading ??= import("./street-accident-scene.ts").then(module => { accidentView = module; });
  return guests ? Promise.all([guests, loading]).then(() => {}) : loading;
}

export interface RoadTrafficSnapshot {
  readonly map?: import("./city-map-data.ts").CityMap | undefined;
  readonly crowdAt?: Readonly<Record<string, number>> | undefined;
  readonly parkedAt?: Readonly<Record<string, Readonly<Record<string, number>>>> | undefined;
  readonly flowsByProfile?: Readonly<Record<string, number>> | undefined;
  readonly seed?: string | undefined;
  /** The road clock's seconds per tick, which the flow vehicles' braking and launching are timed in. */
  readonly tickSeconds?: number | undefined;
  readonly through?: ThroughDrive | undefined;
  readonly drivers?: RoadDrivers | undefined;
  readonly sessionTick?: number | undefined;
  readonly cycleLinks?: readonly number[] | undefined;
  readonly cycleClock?: number | undefined;
  readonly residentScale?: number | undefined;
  readonly library?: boolean | undefined;
  readonly jumped?: boolean | undefined;
  /** Patrols that drive by sight near an accident: the other cars keep off them. */
  readonly patrols?: readonly RoadTrafficPose[] | undefined;
}

export interface SessionTrafficInput {
  readonly driveSide?: "left" | "right" | undefined;
  readonly signals?: readonly SessionTrafficSignalMeta[] | undefined;
  readonly places?: Readonly<Record<string, SessionTrafficPlaceMeta>> | undefined;
  readonly road?: SessionTrafficRoadMeta | undefined;
}

const ROAD_MODES = new Set(["car", "drive", "van", "taxi"]);
const viewRoadMeta = new WeakMap<ViewRoadTraffic, { readonly road: SessionTrafficRoadMeta | undefined; readonly driveSide: "left" | "right"; legacy?: { routes: ViewRoadRoute[]; totalLength: number } }>();
const recordedMotion = new WeakMap<() => void, Map<string, { x: number; z: number; tick: number; vx: number; vz: number }>>();
const lastLibrary = new WeakMap<() => void, boolean>();
const vehicleBox = (mode: string | undefined): { length: number; width: number } =>
  VEHICLE_SIZES[(mode === "car" || mode === "drive" ? "sedan" : mode) as keyof typeof VEHICLE_SIZES] ?? VEHICLE_SIZES.sedan;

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
  const signals: ViewSignalSpec[] = rawSignals.map((sig) => ({
    id: sig.id, at: [sig.at[0], sig.at[1], sig.at[2]],
    poleAt: sig.poleAt ? [sig.poleAt[0], sig.poleAt[1], sig.poleAt[2]] : [sig.at[0] - Math.sin(sig.heading) * 2.4 * side, sig.at[1], sig.at[2] + Math.cos(sig.heading) * 2.4 * side],
    heading: sig.heading, cycleTicks: sig.cycleTicks, openTicks: sig.openTicks, offsetTicks: sig.offsetTicks,
  }));
  const places: ViewParkedPlace[] = rawPlaces.map((p) => ({ id: p.id, kind: p.kind, at: [p.at[0], p.at[2]], spots: p.spots.map((s) => [s[0], s[1] ?? ROAD_Y, s[2], s[3]] as const) }));
  const laneOffsetAt = buildLaneOffsetLookup(meta.road), roomAt = buildRoadRoom(meta.road, driveSide), busRoomAt = buildRoadRoom(meta.road, driveSide, true) ?? roomAt, busLines = meta.road?.busLines ? readBusLines(meta.road.busLines) : undefined;
  const view: ViewRoadTraffic = { driveSide, signals, places, routes, totalRouteLength: totalLength, ...(laneOffsetAt ? { laneOffsetAt } : {}), roomAt, busRoomAt, busLines };
  viewRoadMeta.set(view, { road: meta.road, driveSide });
  return view;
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
    if (place.kind === "depot" || place.kind === "taxi_rank") {
      const primary = place.kind === "depot" ? "van" : "taxi";
      const n = Math.max(0, Math.round(liveParked?.[primary] ?? 0)) + crowdHere;
      if (n > 0) counts.push([primary, n]);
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
        const id = `parked/${place.id}/${mode}/${emitted++}`;
        out.push({ id, vehicleId: id, mode, at: [spot[0], spot[1], spot[2]], heading: spot[3], scale, parked: true, parkingPlace: place.id, architecture });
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
  const parked = visibleParkedPoses(view, snapshot, bounds, scale, architecture);
  const drive = snapshot.through, road = drive?.flow.road;
  const targetTick = renderTick <= 0 ? 0 : Math.ceil(renderTick / SIM_STEP - 1e-9) * SIM_STEP;
  const acc = accidentView && (road?.accidents.length || (snapshot.drivers && accidentView.hasActiveDepart(snapshot.drivers)) || (road && snapshot.map?.hasTerrain))
    ? accidentView.prepareAccidents(view, road, drive, renderTick, snapshot.tickSeconds ?? 1, scale, snapshot.map, snapshot.drivers, snapshot.jumped, targetTick, parked)
    : undefined;
  let flows: ReturnType<typeof visibleFlowVehicles>;
  let outBase: readonly (T | RoadTrafficPose)[] = base;
  let transitBodies: ReturnType<ReturnType<typeof prepareRoadTransit>["bodies"]> | undefined;
  if (snapshot.drivers) {
    const drivers = snapshot.drivers, dm = metres(1) * scale, [bx0, bx1, bz0, bz1] = bounds;
    const cycleScale = snapshot.residentScale ?? RESIDENT_SCALE, baseClock = snapshot.cycleClock ?? snapshot.sessionTick ?? renderTick;
    const pace = snapshot.through?.pace ?? 1;
    const clockScale = snapshot.cycleClock !== undefined && snapshot.sessionTick !== undefined && snapshot.sessionTick !== 0
      ? snapshot.cycleClock / snapshot.sessionTick : 1;
    const motionKey = drivers.clear, simBefore = drivers.atTick(), library = Boolean(snapshot.library), modeChanged = (lastLibrary.get(motionKey) ?? library) !== library;
    lastLibrary.set(motionKey, library);
    const reset = Boolean(snapshot.jumped || modeChanged || simBefore === undefined);
    let motion = recordedMotion.get(motionKey);
    if (!motion || reset) recordedMotion.set(motionKey, (motion = new Map()));
    const recSpeed = new Map<RoadTrafficPose, number>();
    for (let i = 0; i < base.length; i++) {
      const p = base[i]!;
      if (p.parked || p.offstage || (p as { underground?: boolean }).underground || !p.mode || !ROAD_MODES.has(p.mode)
        || !p.at || p.at.length < 3 || Math.abs((p.at[1] ?? ROAD_Y) - ROAD_Y) > .48) continue;
      const x = p.at[0]!, z = p.at[2]!, h = p.heading ?? p.at[3] ?? 0, id = p.id ?? String(i);
      const prev = motion.get(id), dt = prev ? renderTick - prev.tick : 0;
      const [vx, vz] = prev && dt > 1e-5 && dt < 2 && Math.hypot(x - prev.x, z - prev.z) < 12 ? [(x - prev.x) / dt, (z - prev.z) / dt]
        : prev && Math.abs(dt) <= 1e-5 ? [prev.vx, prev.vz] : [0, 0];
      motion.set(id, { x, z, tick: renderTick, vx, vz });
      recSpeed.set(p, Math.max(0, Math.min(8, vx * Math.cos(h) + vz * Math.sin(h))));
    }
    const transit = prepareRoadTransit(base, drivers, view.driveSide, renderTick, snapshot.sessionTick ?? renderTick, pace, snapshot.tickSeconds ?? 1, scale, reset, view.busRoomAt, view.busLines);
    const warm: FlowWarmUp = {
      jumped: snapshot.jumped || modeChanged, room: view.roomAt, reserved: acc?.reserved,
      block: (includeStatic, includeMoving, roadTick, fresh) => {
        if (includeStatic) {
          for (let i = 0; i < parked.length; i++) {
            const pk = parked[i]!; if (!pk.at) continue;
            const z = vehicleBox(pk.mode);
            drivers.block(pk.at[0]!, pk.at[2]!, pk.heading ?? 0, z.length * dm, z.width * dm, true, true);
          }
          for (const [p, rawSpd] of recSpeed) {
            const z = vehicleBox(p.mode), h = p.heading ?? p.at![3] ?? 0;
            const spd = simBefore !== undefined && includeMoving ? rawSpd : 0;
            const lead = spd > .05 ? Math.min(10 * dm, spd * (Math.max(0, targetTick - renderTick) + SIM_STEP * 1.2)) : 0;
            drivers.block(p.at![0]! + Math.cos(h) * lead * .5, p.at![2]! + Math.sin(h) * lead * .5, h, z.length * dm + lead, z.width * dm, true, true, spd);
          }
        }
        for (const { at, mode, heading = 0, moving } of snapshot.patrols ?? []) drivers.block(at![0]!, at![2]!, heading, vehicleBox(mode).length * dm, vehicleBox(mode).width * dm, false, false, moving ? 1 : 0);
        acc?.block(roadTick, includeStatic, transit.bodies());
        transit.step(roadTick, fresh, includeMoving, drivers);
        if (includeMoving && snapshot.cycleLinks) {
          const stepClock = (SIM_STEP / pace) * clockScale;
          const clock = baseClock - ((renderTick - roadTick) / pace) * clockScale;
          const half = Math.min(18, 4.2 * CROWD_CLOCK_SECONDS * Math.abs(stepClock)) * worldUnitsPerMeter(cycleScale) * .6;
          const bnds: [number, number, number, number] = [bx0 - 16, bx1 + 16, bz0 - 16, bz1 + 16];
          const samples = Math.abs(stepClock) > .2 ? [[clock, -1], [clock - stepClock * .5, 0], [clock - stepClock, 1]] as const : [[clock, -1], [clock - stepClock, 1]] as const;
          for (const [atClock, dir] of samples) {
            placeRiders({ rows: snapshot.cycleLinks, bounds: bnds, clock: atClock, residentScale: cycleScale, y: ROAD_Y, library, maxTotal: 20000 }, (at, moving) => {
              const h = at[3]!, ex = moving ? half : 0;
              drivers.block(at[0]! + Math.cos(h) * ex * .5 * dir, at[2]! + Math.sin(h) * ex * .5 * dir, h, 2.05 * dm + ex, 1.0 * dm, true);
            });
          }
        }
        acc?.depart(roadTick);
      },
    };
    flows = visibleFlowVehicles(
      view.routes, view.totalRouteLength, view.signals, view.driveSide,
      snapshot.flowsByProfile, recordedByMode, bounds, renderTick, scale, architecture, road?.seed ?? snapshot.seed ?? "noopolis",
      undefined, snapshot.tickSeconds, snapshot.through, drivers, warm,
    );
    outBase = transit.apply(base, drivers);
    transitBodies = transit.bodies();
  } else {
    // Legacy recordings without through traffic keep the exact pre-driver placement path and open routes.
    const meta = viewRoadMeta.get(view);
    const legacy = meta ? (meta.legacy ??= buildLegacyRoadRoutes(meta.road, meta.driveSide)) : null;
    const legacyRoutes = legacy?.routes ?? view.routes, legacyLen = legacy?.totalLength ?? view.totalRouteLength;
    const recordedMoving = base.filter((p) => !p.parked && !p.offstage && p.mode && ROAD_MODES.has(p.mode) && p.at && p.at.length >= 3);
    const conflictsWith = (ax: number, az: number, ha: number, lenA: number, bx: number, bz: number, hb: number, lenB: number): boolean => {
      const dx = bx - ax, dz = bz - az, maxLen = Math.max(lenA, lenB), cosH = Math.cos(ha - hb);
      if (cosH >= 0.7) { const ca = Math.cos(ha), sa = Math.sin(ha); return Math.abs(-dx * sa + dz * ca) <= 0.9 * scale && Math.abs(dx * ca + dz * sa) < maxLen * 1.15; }
      return cosH > -0.7 && dx * dx + dz * dz < (maxLen * 0.98) ** 2;
    };
    interface Held { x: number; z: number; heading: number; len: number; parked: boolean }
    const held: Held[] = [];
    for (const pk of parked) if (pk.at) held.push({ x: pk.at[0]!, z: pk.at[2]!, heading: 0, len: roadVehicleLength(pk.mode, scale), parked: true });
    for (const rec of recordedMoving) held.push({ x: rec.at![0]!, z: rec.at![2]!, heading: rec.heading ?? 0, len: roadVehicleLength(rec.mode, rec.scale ?? scale), parked: false });
    let longest = roadVehicleLength("van", scale);
    for (const h of held) longest = Math.max(longest, h.len);
    const cell = Math.max(1e-3, Math.hypot(longest * 1.15, 0.9 * scale));
    const grid = new Map<number, Held[]>(), cellKey = (ix: number, iz: number): number => ix * 0x100000 + iz;
    const hold = (h: Held): void => {
      const key = cellKey(Math.floor(h.x / cell), Math.floor(h.z / cell)), list = grid.get(key);
      if (list) list.push(h); else grid.set(key, [h]);
    };
    for (const h of held) hold(h);
    const acceptFlow = (x: number, z: number, heading: number, mode: "car" | "van" | "taxi"): boolean => {
      const lenF = roadVehicleLength(mode, scale), ix = Math.floor(x / cell), iz = Math.floor(z / cell);
      for (let gx = ix - 1; gx <= ix + 1; gx++) for (let gz = iz - 1; gz <= iz + 1; gz++) {
        for (const h of grid.get(cellKey(gx, gz)) ?? []) {
          if (h.parked) {
            const minGap = Math.max(lenF, h.len) * 0.95, dx = x - h.x, dz = z - h.z;
            if (dx * dx + dz * dz < minGap * minGap) return false;
          } else if (conflictsWith(x, z, heading, lenF, h.x, h.z, h.heading, h.len)) return false;
        }
      }
      hold({ x, z, heading, len: lenF, parked: false });
      return true;
    };
    flows = visibleFlowVehicles(
      legacyRoutes, legacyLen, view.signals, view.driveSide,
      snapshot.flowsByProfile, recordedByMode, bounds, renderTick, scale, architecture, road?.seed ?? snapshot.seed ?? "noopolis",
      acceptFlow, snapshot.tickSeconds, snapshot.through, undefined, { reserved: acc?.initialReserved },
    );
  }
  const signals = visibleSignalPoses(view, bounds, renderTick, scale);
  const done = acc?.finish(bounds, flows, transitBodies);
  if (done?.active) {
    const visible = done.all.filter(p => p.at![0]! >= bounds[0] && p.at![0]! <= bounds[1] && p.at![2]! >= bounds[2] && p.at![2]! <= bounds[3]);
    const free = accidentView!.passingTraffic(done.all, scale, snapshot.map, parked);
    const recorded = outBase.filter(p => !p.mode || !ROAD_MODES.has(p.mode) || free(p));
    const spaces = parked.filter(free);
    return [...recorded, ...visible, ...flows.filter(free), ...spaces, ...signals];
  }
  return signals.length || parked.length || flows.length || outBase !== base ? [...outBase, ...flows, ...parked, ...signals] : base as (T | RoadTrafficPose)[];
}
