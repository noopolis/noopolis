// Pure, view-only helpers for live road traffic rendering: signal phase calculation, parked
// vehicles at OSM parking lots/garages/bays/depots/ranks, and frustum-culled unrecorded cohort
// cars/vans/taxis along the city's road links. Never imports simulation or three.js.
import type { CityRoadTrafficPlan, TrafficSignalSpec } from "./city-map-traffic.ts";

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
  readonly flowsByProfile?: Readonly<Record<string, number>> | undefined;
  readonly crowdByProfile?: Readonly<Record<string, number>> | undefined;
  readonly crowdAt?: Readonly<Record<string, number>> | undefined;
  readonly parkedAt?: Readonly<Record<string, Readonly<Record<string, number>>>> | undefined;
}

const AMBER_TICKS = 1;

/** Computes a cyclic signal's live green / amber / red phase from the current tick. */
export function signalPhaseAt(signal: Pick<TrafficSignalSpec, "cycleTicks" | "openTicks" | "offsetTicks">, tick: number): SignalPhase {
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

/** Emits live traffic signal lamp poses inside the visible ground bounds. */
export function visibleSignalPoses(
  plan: CityRoadTrafficPlan,
  bounds: readonly [number, number, number, number],
  renderTick: number,
  scale: number,
): RoadTrafficPose[] {
  const [minX, maxX, minZ, maxZ] = bounds;
  const out: RoadTrafficPose[] = [];
  const side = plan.profile.driveSide === "left" ? -1 : 1;
  for (const sig of plan.signals) {
    const [x, y, z] = sig.at;
    if (x < minX || x > maxX || z < minZ || z > maxZ) continue;
    const curb = 1.55 * scale * side;
    const sx = x - Math.sin(sig.heading) * curb;
    const sz = z + Math.cos(sig.heading) * curb;
    const phase = signalPhaseAt(sig, renderTick);
    out.push({
      id: `signal/${sig.id}`,
      mode: "signal",
      vehicleModel: `signal-${phase}`,
      at: [sx, y, sz],
      heading: sig.heading,
      scale,
    });
  }
  return out;
}

/** Emits visible parked cars, vans, and taxis at OSM parking lots, bays, depots, and taxi ranks. */
export function visibleParkedPoses(
  plan: CityRoadTrafficPlan,
  snapshot: RoadTrafficSnapshot,
  bounds: readonly [number, number, number, number],
  scale: number,
  architecture: string,
): RoadTrafficPose[] {
  const [minX, maxX, minZ, maxZ] = bounds;
  const out: RoadTrafficPose[] = [];
  const places = [...plan.parking, ...plan.depots, ...plan.taxiRanks];

  for (const place of places) {
    const [px, pz] = place.at;
    if (px < minX - 10 || px > maxX + 10 || pz < minZ - 10 || pz > maxZ + 10) continue;
    const liveParked = snapshot.parkedAt?.[place.id];
    const crowdHere = snapshot.crowdAt?.[place.id] ?? 0;

    const counts: { mode: "car" | "van" | "taxi"; n: number }[] = [];
    if (place.kind === "depot") {
      const vans = Math.max(liveParked?.["van"] ?? 0, Math.min(place.spots.length, Math.max(1, Math.round(crowdHere * 0.6))));
      if (vans > 0) counts.push({ mode: "van", n: vans });
    } else if (place.kind === "taxi_rank") {
      const taxis = Math.max(liveParked?.["taxi"] ?? 0, Math.min(place.spots.length, Math.max(1, Math.round(crowdHere * 0.65))));
      if (taxis > 0) counts.push({ mode: "taxi", n: taxis });
    } else {
      const liveCars = liveParked?.["car"] ?? 0;
      const liveVans = liveParked?.["van"] ?? 0;
      const liveTaxis = liveParked?.["taxi"] ?? 0;
      const ambient = place.kind === "street" || place.kind === "surface"
        ? Math.min(place.spots.length, Math.max(1, Math.round(place.spots.length * (0.28 + plan.profile.carShare))))
        : Math.min(place.spots.length, Math.max(1, Math.round(place.spots.length * 0.35)));
      const cars = Math.max(liveCars, ambient);
      if (cars > 0) counts.push({ mode: "car", n: cars });
      if (liveVans > 0) counts.push({ mode: "van", n: liveVans });
      if (liveTaxis > 0) counts.push({ mode: "taxi", n: liveTaxis });
    }

    let spotIdx = 0;
    for (const { mode, n } of counts) {
      for (let k = 0; k < n && spotIdx < place.spots.length; k++, spotIdx++) {
        const spot = place.spots[spotIdx]!;
        const id = `parked/${place.id}/${mode}/${spotIdx}`;
        out.push({
          id,
          vehicleId: id,
          mode,
          at: [spot[0], spot[1], spot[2]],
          heading: spot[3],
          scale,
          parked: true,
          parkingPlace: place.id,
          architecture,
        });
      }
    }
  }
  return out;
}

/**
 * Places deterministic, frustum-culled road vehicles for unrecorded cohort traffic
 * (`flows.byProfile` minus already recorded moving vehicles), staying in the right lane
 * and stopping cleanly behind red signals.
 */
export function visibleUnrecordedTraffic(
  plan: CityRoadTrafficPlan,
  snapshot: RoadTrafficSnapshot,
  recordedCounts: Readonly<Record<"car" | "van" | "taxi", number>>,
  bounds: readonly [number, number, number, number],
  renderTick: number,
  scale: number,
  architecture: string,
): RoadTrafficPose[] {
  const byProfile = snapshot.flowsByProfile ?? snapshot.crowdByProfile;
  if (!byProfile || !plan.links.length) return [];

  const needed: { mode: "car" | "van" | "taxi"; count: number }[] = [];
  for (const mode of ["car", "van", "taxi"] as const) {
    const extra = Math.max(0, Math.round(byProfile[mode] ?? 0) - (recordedCounts[mode] ?? 0));
    if (extra > 0) needed.push({ mode, count: Math.min(60, extra) });
  }
  if (!needed.length) return [];

  const [minX, maxX, minZ, maxZ] = bounds;
  const signalByNode = new Map<number, TrafficSignalSpec>();
  for (const sig of plan.signals) signalByNode.set(sig.node, sig);

  const visibleLinks: { ax: number; ay: number; az: number; bx: number; bz: number; heading: number; len: number; toNode: number; idx: number }[] = [];
  for (let i = 0; i < plan.links.length; i++) {
    const link = plan.links[i]!;
    const a = plan.nodes[link.from], b = plan.nodes[link.to];
    if (!a || !b) continue;
    const ax = a.at[0], az = a.at[2], bx = b.at[0], bz = b.at[2];
    if (Math.max(ax, bx) < minX || Math.min(ax, bx) > maxX || Math.max(az, bz) < minZ || Math.min(az, bz) > maxZ) continue;
    const dx = bx - ax, dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 3.0) continue;
    visibleLinks.push({ ax, ay: a.at[1], az, bx, bz, heading: Math.atan2(dz, dx), len, toNode: link.to, idx: i });
  }
  if (!visibleLinks.length) return [];

  const out: RoadTrafficPose[] = [];
  const stepPerTick = Math.max(0.03, (plan.profile.speedKmh / 3.6) * 0.015);
  for (const { mode, count } of needed) {
    const modeSalt = mode === "car" ? 17 : mode === "van" ? 53 : 97;
    for (let k = 0; k < count; k++) {
      const seg = visibleLinks[(k * 7 + modeSalt) % visibleLinks.length]!;
      const speed = mode === "van" ? stepPerTick * 0.85 : mode === "taxi" ? stepPerTick * 1.05 : stepPerTick;
      const rawT = ((k * 0.371 + renderTick * speed * (12 / Math.max(6, seg.len))) % 1 + 1) % 1;
      const sig = signalByNode.get(seg.toNode);
      const red = sig !== undefined && signalPhaseAt(sig, renderTick) === "red";
      const holdT = Math.max(0.15, 1 - (2.4 * scale) / seg.len);
      const waiting = red && rawT >= holdT;
      const t = waiting ? holdT : rawT;
      const [ox, oz] = laneOffsetXZ(seg.heading, plan.profile.driveSide, scale);
      const x = seg.ax + (seg.bx - seg.ax) * t + ox;
      const z = seg.az + (seg.bz - seg.az) * t + oz;
      const id = `cohort-traffic/${mode}/${seg.idx}/${k}`;
      out.push({
        id,
        vehicleId: id,
        mode,
        at: [x, seg.ay, z],
        heading: seg.heading,
        scale,
        moving: !waiting,
        waiting,
        ...(waiting && { navigation: "waiting" }),
        architecture,
      });
    }
  }
  return out;
}

/** Appends visible signals, parked cars/vans/taxis, and unrecorded cohort traffic to `base`. */
export function appendRoadTrafficPoses<T extends RoadTrafficPose>(
  plan: CityRoadTrafficPlan,
  base: readonly T[],
  snapshot: RoadTrafficSnapshot,
  bounds: readonly [number, number, number, number],
  renderTick: number,
  scale: number,
  architecture: string,
): (T | RoadTrafficPose)[] {
  const recRoad = { car: 0, van: 0, taxi: 0 };
  for (const v of base) {
    if (v.parked || v.offstage) continue;
    if (v.mode === "car" || v.mode === "drive") recRoad.car++;
    else if (v.mode === "van") recRoad.van++;
    else if (v.mode === "taxi") recRoad.taxi++;
  }
  const signals = visibleSignalPoses(plan, bounds, renderTick, scale);
  const parked = visibleParkedPoses(plan, snapshot, bounds, scale, architecture);
  const extra = visibleUnrecordedTraffic(plan, snapshot, recRoad, bounds, renderTick, scale, architecture);
  return signals.length || parked.length || extra.length ? [...base, ...extra, ...parked, ...signals] : [...base];
}
