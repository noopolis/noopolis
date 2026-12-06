// Pure, view-only helpers for live road traffic rendering: lightweight (< 2 ms) main-thread
// view traffic builder, signal phase calculation, parked vehicles at OSM parking lots/garages/
// bays/depots/ranks, and frustum-culled unrecorded cohort cars/vans/taxis along road edges.
import type { CityMap } from "./city-map-data.ts";
import { WAY_ONEWAY, WAY_TUNNEL } from "./city-map-format.ts";
import { ROAD_Y } from "./city-map-levels.ts";
import { resolveCityTrafficProfile, type CityTrafficProfile } from "./city-traffic-config.ts";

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

export interface ViewSignalSpec {
  readonly id: string;
  readonly at: readonly [number, number, number];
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

export interface ViewRoadSeg {
  readonly ax: number;
  readonly ay: number;
  readonly az: number;
  readonly bx: number;
  readonly bz: number;
  readonly heading: number;
  readonly len: number;
  readonly signalIdx: number;
}

export interface ViewRoadTraffic {
  readonly profile: CityTrafficProfile;
  readonly signals: readonly ViewSignalSpec[];
  readonly places: readonly ViewParkedPlace[];
  readonly segments: readonly ViewRoadSeg[];
}

const AMBER_TICKS = 1;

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

function lineSpots(ax: number, az: number, bx: number, bz: number, count: number, side: number): [number, number, number, number][] {
  const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
  if (len < 2) return [];
  const ux = dx / len, uz = dz / len, heading = Math.atan2(dz, dx);
  const curb = 1.45 * side;
  const ox = -uz * curb, oz = ux * curb;
  const spots: [number, number, number, number][] = [];
  const step = Math.min(3.4, (len * 0.72) / Math.max(1, count));
  const start = len * 0.5 - ((count - 1) * step) * 0.5;
  for (let i = 0; i < count; i++) {
    const along = Math.max(1, Math.min(len - 1, start + i * step));
    spots.push([ax + ux * along + ox, ROAD_Y, az + uz * along + oz, heading]);
  }
  return spots;
}

const viewRoadCache = new WeakMap<CityMap, Map<string, ViewRoadTraffic | null>>();

/**
 * Builds lightweight (< 2 ms) view-only signal, parking and road-segment tables directly from the
 * decoded city map. Runs in an idle slice with zero graph search or Dijkstra.
 */
export function buildViewRoadTraffic(cityId: string, map: CityMap): ViewRoadTraffic | null {
  let byCity = viewRoadCache.get(map);
  if (byCity?.has(cityId)) return byCity.get(cityId) ?? null;
  if (!byCity) viewRoadCache.set(map, (byCity = new Map()));
  const profile = resolveCityTrafficProfile(cityId, undefined);
  if (!profile || !map.ways.length) {
    byCity.set(cityId, null);
    return null;
  }
  const side = profile.driveSide === "left" ? -1 : 1;

  // 1. Collect drivable road segments directly from decoded OSM ways (zero graph construction).
  const segments: ViewRoadSeg[] = [];
  for (const way of map.ways) {
    if ((way.kind !== "main" && way.kind !== "street") || (way.flags & WAY_TUNNEL) || way.points.length < 2) continue;
    const oneway = Boolean(way.flags & WAY_ONEWAY);
    let prev = way.points[0]!;
    for (let i = 1; i < way.points.length; i++) {
      const cur = way.points[i]!;
      const dx = cur[0] - prev[0], dz = cur[1] - prev[1], len = Math.hypot(dx, dz);
      if (len < 4.5 && i < way.points.length - 1) continue;
      if (len >= 3.0) {
        const heading = Math.atan2(dz, dx);
        segments.push({ ax: prev[0], ay: ROAD_Y, az: prev[1], bx: cur[0], bz: cur[1], heading, len, signalIdx: -1 });
        if (!oneway) {
          segments.push({ ax: cur[0], ay: ROAD_Y, az: cur[1], bx: prev[0], bz: prev[1], heading: Math.atan2(-dz, -dx), len, signalIdx: -1 });
        }
      }
      prev = cur;
    }
  }
  if (!segments.length) return null;

  // 2. Deduplicated OSM signalised junctions matched to nearest road edge heading.
  const signals: ViewSignalSpec[] = [];
  for (const furn of map.furniture) {
    if (furn.kind !== "signals") continue;
    const [fx, fz] = furn.at;
    if (signals.some((s) => Math.hypot(s.at[0] - fx, s.at[2] - fz) < 14)) continue;
    let bestH = 0, bestD2 = 100;
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i]!;
      const mx = (seg.ax + seg.bx) * 0.5, mz = (seg.az + seg.bz) * 0.5;
      const d2 = (mx - fx) ** 2 + (mz - fz) ** 2;
      if (d2 < bestD2) { bestD2 = d2; bestH = seg.heading; }
    }
    const idx = signals.length;
    signals.push({
      id: `sig-${idx}`,
      at: [fx, ROAD_Y, fz],
      heading: bestH,
      cycleTicks: profile.signalCycleTicks,
      openTicks: profile.signalOpenTicks,
      offsetTicks: (idx * 3) % profile.signalCycleTicks,
    });
    if (signals.length >= 40) break;
  }

  // Tag road segments whose end approaches a signalised junction.
  const taggedSegments = segments.map((seg): ViewRoadSeg => {
    let signalIdx = -1, bestD2 = 64;
    for (let i = 0; i < signals.length; i++) {
      const s = signals[i]!;
      const d2 = (seg.bx - s.at[0]) ** 2 + (seg.bz - s.at[2]) ** 2;
      if (d2 < bestD2) { bestD2 = d2; signalIdx = i; }
    }
    return signalIdx >= 0 ? { ...seg, signalIdx } : seg;
  });

  // 3. Extract visible parking spots (OSM surface lots + garages + curb bays + taxi ranks).
  const places: ViewParkedPlace[] = [];
  let lotIdx = 0;
  for (const cover of map.cover) {
    const ring = cover.rings[0];
    if (cover.kind !== "parking" || !ring?.length) continue;
    let cx = 0, cz = 0;
    for (const [x, z] of ring) { cx += x; cz += z; }
    cx /= ring.length; cz /= ring.length;
    if (places.some((p) => Math.hypot(p.at[0] - cx, p.at[1] - cz) < 18)) continue;
    const spots: [number, number, number, number][] = [];
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 3; c++) spots.push([cx + (c - 1) * 2.5, ROAD_Y, cz + (r - 0.5) * 3.1, 0]);
    }
    places.push({ id: `park-lot-${lotIdx++}`, kind: "surface", at: [cx, cz], spots });
    if (places.length >= 12) break;
  }
  // Street curb parking bays & taxi ranks spaced along long road segments.
  const stride = Math.max(1, Math.floor(taggedSegments.length / 26));
  let streetIdx = 0, rankIdx = 0;
  for (let i = 0; i < taggedSegments.length && streetIdx + rankIdx < 24; i += stride) {
    const seg = taggedSegments[i]!;
    if (seg.len < 9) continue;
    const mx = (seg.ax + seg.bx) * 0.5, mz = (seg.az + seg.bz) * 0.5;
    if (places.some((p) => Math.hypot(p.at[0] - mx, p.at[1] - mz) < 22)) continue;
    if (rankIdx < profile.maxTaxiRanks && i % (stride * 4) === 0) {
      const spots = lineSpots(seg.ax, seg.az, seg.bx, seg.bz, 3, side);
      if (spots.length) places.push({ id: `taxi-rank-${rankIdx++}`, kind: "taxi_rank", at: [mx, mz], spots });
    } else {
      const spots = lineSpots(seg.ax, seg.az, seg.bx, seg.bz, 4, side);
      if (spots.length) places.push({ id: `park-street-${streetIdx++}`, kind: "street", at: [mx, mz], spots });
    }
  }

  const built: ViewRoadTraffic = { profile, signals, places, segments: taggedSegments };
  byCity.set(cityId, built);
  return built;
}

/** Emits live traffic signal lamp poses inside the visible ground bounds. */
export function visibleSignalPoses(
  view: ViewRoadTraffic,
  bounds: readonly [number, number, number, number],
  renderTick: number,
  scale: number,
): RoadTrafficPose[] {
  const [minX, maxX, minZ, maxZ] = bounds;
  const out: RoadTrafficPose[] = [];
  const side = view.profile.driveSide === "left" ? -1 : 1;
  for (const sig of view.signals) {
    const [x, y, z] = sig.at;
    if (x < minX || x > maxX || z < minZ || z > maxZ) continue;
    const curb = 1.55 * scale * side;
    const sx = x - Math.sin(sig.heading) * curb;
    const sz = z + Math.cos(sig.heading) * curb;
    out.push({
      id: `signal/${sig.id}`,
      mode: "signal",
      vehicleModel: `signal-${signalPhaseAt(sig, renderTick)}`,
      at: [sx, y, sz],
      heading: sig.heading,
      scale,
    });
  }
  return out;
}

/** Emits visible parked cars, vans, and taxis at OSM parking lots, bays, depots, and taxi ranks. */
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
    const [px, pz] = place.at;
    if (px < minX - 10 || px > maxX + 10 || pz < minZ - 10 || pz > maxZ + 10) continue;
    const liveParked = snapshot.parkedAt?.[place.id];
    const crowdHere = snapshot.crowdAt?.[place.id] ?? 0;
    const mode: "car" | "van" | "taxi" = place.kind === "depot" ? "van" : place.kind === "taxi_rank" ? "taxi" : "car";
    const liveN = liveParked?.[mode] ?? 0;
    const baseline = place.kind === "taxi_rank"
      ? Math.min(place.spots.length, Math.max(2, Math.round(crowdHere * 0.6)))
      : Math.min(place.spots.length, Math.max(1, Math.round(place.spots.length * (0.35 + view.profile.carShare))));
    const n = Math.min(place.spots.length, Math.max(liveN, baseline));
    for (let k = 0; k < n; k++) {
      const spot = place.spots[k]!;
      const id = `parked/${place.id}/${mode}/${k}`;
      out.push({
        id, vehicleId: id, mode, at: [spot[0], spot[1], spot[2]], heading: spot[3],
        scale, parked: true, parkingPlace: place.id, architecture,
      });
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
  view: ViewRoadTraffic,
  snapshot: RoadTrafficSnapshot,
  recordedCounts: Readonly<Record<"car" | "van" | "taxi", number>>,
  bounds: readonly [number, number, number, number],
  renderTick: number,
  scale: number,
  architecture: string,
): RoadTrafficPose[] {
  const byProfile = snapshot.flowsByProfile ?? snapshot.crowdByProfile;
  if (!byProfile || !view.segments.length) return [];
  const needed: { mode: "car" | "van" | "taxi"; count: number }[] = [];
  for (const mode of ["car", "van", "taxi"] as const) {
    const extra = Math.max(0, Math.round(byProfile[mode] ?? 0) - (recordedCounts[mode] ?? 0));
    if (extra > 0) needed.push({ mode, count: Math.min(60, extra) });
  }
  if (!needed.length) return [];

  const [minX, maxX, minZ, maxZ] = bounds;
  const visible: { seg: ViewRoadSeg; idx: number }[] = [];
  for (let i = 0; i < view.segments.length; i++) {
    const seg = view.segments[i]!;
    if (Math.max(seg.ax, seg.bx) < minX || Math.min(seg.ax, seg.bx) > maxX || Math.max(seg.az, seg.bz) < minZ || Math.min(seg.az, seg.bz) > maxZ) continue;
    visible.push({ seg, idx: i });
  }
  if (!visible.length) return [];
  visible.sort((a, b) => (b.seg.signalIdx >= 0 ? 1 : 0) - (a.seg.signalIdx >= 0 ? 1 : 0) || b.seg.len - a.seg.len);

  const out: RoadTrafficPose[] = [];
  const stepPerTick = Math.max(0.03, (view.profile.speedKmh / 3.6) * 0.015);
  const queuedOnSeg = new Map<number, number>();
  for (const { mode, count } of needed) {
    const salt = mode === "car" ? 0 : mode === "van" ? 3 : 5;
    for (let k = 0; k < count; k++) {
      const { seg, idx } = visible[(k * 3 + salt) % visible.length]!;
      const speed = mode === "van" ? stepPerTick * 0.85 : mode === "taxi" ? stepPerTick * 1.05 : stepPerTick;
      const rawT = ((k * 0.371 + renderTick * speed * (12 / Math.max(6, seg.len))) % 1 + 1) % 1;
      const sig = seg.signalIdx >= 0 ? view.signals[seg.signalIdx] : undefined;
      const red = sig !== undefined && signalPhaseAt(sig, renderTick) === "red";
      const slot = red ? (queuedOnSeg.get(idx) ?? 0) : 0;
      const holdT = Math.max(0.12, 1 - ((2.2 + slot * 2.8) * scale) / seg.len);
      const waiting = red && rawT >= Math.max(0.12, holdT - 0.35);
      if (waiting) queuedOnSeg.set(idx, slot + 1);
      const t = waiting ? holdT : rawT;
      const [ox, oz] = laneOffsetXZ(seg.heading, view.profile.driveSide, scale);
      const id = `cohort-traffic/${mode}/${idx}/${k}`;
      out.push({
        id, vehicleId: id, mode,
        at: [seg.ax + (seg.bx - seg.ax) * t + ox, seg.ay, seg.az + (seg.bz - seg.az) * t + oz],
        heading: seg.heading, scale, moving: !waiting, waiting,
        ...(waiting && { navigation: "waiting" }), architecture,
      });
    }
  }
  return out;
}

/** Appends visible signals, parked cars/vans/taxis, and unrecorded cohort traffic to `base`. */
export function appendRoadTrafficPoses<T extends RoadTrafficPose>(
  view: ViewRoadTraffic,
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
  const signals = visibleSignalPoses(view, bounds, renderTick, scale);
  const parked = visibleParkedPoses(view, snapshot, bounds, scale, architecture);
  const extra = visibleUnrecordedTraffic(view, snapshot, recRoad, bounds, renderTick, scale, architecture);
  return signals.length || parked.length || extra.length ? [...base, ...extra, ...parked, ...signals] : [...base];
}
