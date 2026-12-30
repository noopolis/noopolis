// Compact build-time storage, full input fingerprinting, and fast reconstruction of solved real-city transit stop placements.
// Pure layout geometry (no three.js, no DOM).
import { CITY_UNIT } from "@noopolis/model";
import { cityMapFiles } from "#city-maps";
import { VEHICLE_SIZES } from "../../../shared/layout/index.ts";
import type { CityMap } from "./city-map-data.ts";
import { WAY_TUNNEL } from "./city-map-format.ts";
import { WALK_Y } from "./city-map-levels.ts";
import { projectOnSegment } from "./city-map-plane.ts";
import { DRIVABLE_WAYS, RAIL_BALLAST_HALF, TRAM_BED_HALF, wayHalfWidth } from "./city-map-way-width.ts";
import {
  ELEVATED_CANOPY_BASE, STOP_BARRIER_CLEARANCE, STOP_BUILDING_CLEARANCE, STOP_CROSSING_CLEARANCE,
  STOP_CYCLEWAY_CLEARANCE, STOP_DOOR_CLEARANCE, STOP_MAX_BOARDING_REACH, STOP_MUTUAL_CLEARANCE,
  STOP_PARKED_CAR_CLEARANCE, STOP_RAIL_CLEARANCE, STOP_ROAD_CLEARANCE, STOP_TRAM_CLEARANCE,
  STOP_TREE_CLEARANCE, STOP_WATER_CLEARANCE, stopFootprint, type PlacedStopBox, type StopForm,
} from "./city-stop-clearance.ts";
import { normalize2, type PlacedStop } from "./city-stop-placement.ts";
import { STOP_VEHICLE_CLEARANCE } from "./city-stop-vehicle.ts";
import { cityDriveSide } from "./city-traffic-config.ts";
import type { BakedPlacedStopEntry, BakedPlacedStops } from "./city-transit-format.ts";
import type { ResolvedTransitLine, ResolvedTransitNetwork } from "./city-transit-hubs.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

export interface RealStopCluster {
  key: string; hubId: string; name: string;
  mode: "bus" | "tram" | "subway" | "train";
  terminal: boolean; lineId: string; stopId: string; placement: PlacedStop;
}

export interface RealTransitPlacement {
  stops: RealStopCluster[];
  /** Waiting rider poses `[x, y, z]` keyed by `serviceId -> stopId` (both forward and `-r` reverse stops). */
  stopPoses: Map<string, Map<string, Point3>>;
  /** Where each baked underground station's street stairwell is drawn, keyed by entrance id (see `settleStationEntrances`). */
  stationEntrances: Map<string, Point2>;
}

export interface RawStopCluster {
  key: string; hubId: string; name: string; mode: "bus" | "tram" | "subway";
  ride: Point2; tangent?: Point2 | undefined; terminal: boolean;
  lineIds: Set<string>; firstLineId: string; firstStopId: string;
  members: { serviceId: string; stopId: string; reverseId?: string }[];
}

const SOLVER_VERSION = 6;
const FORM_TO_CHAR: Readonly<Record<StopForm, string>> = { shelter: "s", platform: "p", pole: "o", entrance: "e", wall: "w" };
const CHAR_TO_FORM: Readonly<Record<string, StopForm>> = { s: "shelter", p: "platform", o: "pole", e: "entrance", w: "wall" };

export const realTransitCacheKey = (network: ResolvedTransitNetwork, scale: number): string =>
  `${scale}:${network.lines.map((l) => l.id).join(",")}`;

/** Fast deterministic dual-32-bit FNV-1a fingerprint covering every map, network, vehicle, clearance and parked-car input read by the stop solver. */
export function stopSolverFingerprint(
  map: CityMap,
  network: ResolvedTransitNetwork,
  scale: number,
  parkedCars: readonly number[] = [],
  doors: readonly Point2[] = [],
): string {
  let h1 = 0x811c9dc5 | 0, h2 = 0x9e3779b9 | 0;
  const num = (v: number): void => {
    const n = Math.round(v * 1000) | 0;
    h1 = Math.imul(h1 ^ n, 0x01000193);
    h2 = Math.imul(h2 ^ (n + 0x517cc1b7), 0x85ebca6b);
  };
  const str = (s: string): void => {
    num(s.length);
    for (let i = 0; i < s.length; i++) num(s.charCodeAt(i));
  };
  const pts = (list: readonly Point2[]): void => {
    num(list.length);
    for (let i = 0; i < list.length; i++) { const p = list[i]!; num(p[0]); num(p[1]); }
  };

  // Solver constants, footprints, vehicle dimensions and drive side.
  num(SOLVER_VERSION); num(scale); num(CITY_UNIT); str(cityDriveSide(map.city));
  for (const k of ["bus", "double-decker-bus", "tram"] as const) {
    num(VEHICLE_SIZES[k].length); num(VEHICLE_SIZES[k].width);
  }
  num(TRAM_BED_HALF); num(RAIL_BALLAST_HALF); num(STOP_VEHICLE_CLEARANCE);
  num(STOP_ROAD_CLEARANCE); num(STOP_CYCLEWAY_CLEARANCE); num(STOP_TRAM_CLEARANCE); num(STOP_RAIL_CLEARANCE);
  num(STOP_BARRIER_CLEARANCE); num(STOP_BUILDING_CLEARANCE); num(STOP_WATER_CLEARANCE); num(STOP_CROSSING_CLEARANCE);
  num(STOP_TREE_CLEARANCE); num(STOP_DOOR_CLEARANCE); num(STOP_PARKED_CAR_CLEARANCE); num(STOP_MUTUAL_CLEARANCE);
  num(STOP_MAX_BOARDING_REACH); num(ELEVATED_CANOPY_BASE);
  for (const mode of ["bus", "tram", "train", "subway"] as const) {
    for (const form of ["shelter", "platform", "pole", "entrance", "wall"] as const) {
      const fp = stopFootprint(mode, form, scale);
      num(fp.halfU); num(fp.backV); num(fp.frontV);
    }
  }

  // Every map geometry input read by StopClearanceIndex, vehiclesPassingStops, and settleStationEntrances.
  num(map.hasTerrain ? 1 : 0);
  pts(map.outline);
  num(map.ways.length);
  for (const w of map.ways) {
    if (w.flags & WAY_TUNNEL || w.points.length < 2) continue;
    if (!DRIVABLE_WAYS.has(w.kind) && w.kind !== "cycleway") continue;
    str(w.kind); num(w.flags); num(wayHalfWidth(w)); pts(w.points);
  }
  num(map.rails.length);
  for (const r of map.rails) {
    if (r.flags & WAY_TUNNEL || r.points.length < 2 || (r.kind !== "tram" && r.kind !== "rail")) continue;
    str(r.kind); num(r.flags); pts(r.points);
  }
  num(map.barriers.length);
  for (const b of map.barriers) {
    if (b.kind === "kerb" || b.points.length < 2) continue;
    str(b.kind); pts(b.points);
  }
  num(map.buildings.length);
  for (const b of map.buildings) {
    if (b.outline || b.hidden) continue;
    const base = b.base - (map.hasTerrain ? map.groundOffset(b.centre[0], b.centre[1]) : 0);
    if (base >= ELEVATED_CANOPY_BASE || (b.rings[0]?.length ?? 0) < 3) continue;
    num(base); num(b.rings.length);
    for (const ring of b.rings) pts(ring);
  }
  num(map.water.length);
  for (const rings of map.water) {
    if ((rings[0]?.length ?? 0) < 3) continue;
    num(rings.length);
    for (const ring of rings) pts(ring);
  }
  num(map.cover.length);
  for (const c of map.cover) {
    if (c.kind !== "platform" || (c.rings[0]?.length ?? 0) < 3) continue;
    num(c.rings.length);
    for (const ring of c.rings) pts(ring);
  }
  for (const item of map.furniture) {
    if (item.kind !== "crossing" && item.kind !== "signals") continue;
    str(item.kind); num(item.at[0]); num(item.at[1]);
  }
  pts(map.trees);

  // Every transit network input read by collectStopClusters, vehiclesPassingStops, and settleStationEntrances.
  num(network.lines.length);
  for (const l of network.lines) {
    str(l.id); str(l.mode); num(l.underground ? 1 : 0); str(l.vehicleModel);
    pts(l.points);
    if (l.layers) { num(l.layers.length); for (const v of l.layers) num(v); }
    num(l.stops.length);
    for (let i = 0; i < l.stops.length; i++) {
      const s = l.stops[i]!;
      str(s.id); str(s.name); str(l.hubIds[i] ?? ""); num(s.edge ? 1 : 0); num(s.at[0]); num(s.at[1]);
      if (s.entrance) { num(s.entrance[0]); num(s.entrance[1]); }
    }
  }
  for (const h of network.hubs) { str(h.id); str(h.name); num(h.at[0]); num(h.at[1]); }
  for (const e of network.entrances ?? []) { str(e.id); str(e.name); str(e.label ?? ""); str(e.mode); num(e.at[0]); num(e.at[1]); }
  for (const st of network.stations ?? []) {
    num(st.entrances.length);
    for (const e of st.entrances) { str(e.id); num(e.at[0]); num(e.at[1]); num(e.yaw); }
  }
  const traffic = cityMapFiles(map.city)?.traffic;
  if (traffic) {
    num(traffic.nodes.length);
    for (const nd of traffic.nodes) { num(nd.at[0] ?? 0); num(nd.at[2] ?? 0); num(nd.heading); }
    num(traffic.links.length);
    for (const lk of traffic.links) { num(lk.from); num(lk.to); num(lk.oneway ? 1 : 0); num(lk.half ?? 0); }
  }
  num(parkedCars.length);
  for (let i = 0; i < parkedCars.length; i++) num(parkedCars[i]!);
  pts(doors);

  return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
}

function lineTangentAt(line: ResolvedTransitLine, target: Point2): Point2 | undefined {
  const pts = line.points;
  if (pts.length < 2) return undefined;
  let bestDist = Infinity, bestIdx = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const d = projectOnSegment(target, pts[i]!, pts[i + 1]!).distance;
    if (d < bestDist) { bestDist = d; bestIdx = i; }
  }
  const a = pts[bestIdx]!, b = pts[bestIdx + 1]!;
  return normalize2(b[0] - a[0], b[1] - a[1]);
}

/** Collects and orders the deduplicated surface stop clusters of `network` deterministically. */
export function collectStopClusters(network: ResolvedTransitNetwork): RawStopCluster[] {
  const clusters: RawStopCluster[] = [];
  for (const line of network.lines) {
    const isSurfaceStop = !line.underground && (line.mode === "bus" || line.mode === "tram");
    const isSubwayEntrance = line.mode === "subway" && line.stops.some((s) => s.entrance !== undefined);
    if (!isSurfaceStop && !isSubwayEntrance) continue;
    const serviceId = `line-${line.id}`;
    const mode: "bus" | "tram" | "subway" = isSubwayEntrance ? "subway" : (line.mode as "bus" | "tram");
    for (let i = 0; i < line.stops.length; i++) {
      const stop = line.stops[i]!;
      if (stop.edge) continue;
      const ridePoint = mode === "subway" ? stop.entrance : stop.at;
      if (!ridePoint) continue;
      const hubId = line.hubIds[i]!;
      const terminal = i === 0 || i === line.stops.length - 1;
      const reverseId = i > 0 && i < line.stops.length - 1 ? `${stop.id}-r` : undefined;
      let match = clusters.find((c) => {
        if (c.mode !== mode) return false;
        if (mode === "subway" && c.hubId === hubId) return true;
        const dist = Math.hypot(c.ride[0] - ridePoint[0], c.ride[1] - ridePoint[1]);
        return dist <= 10 || (c.hubId === hubId && dist <= 16);
      });
      if (!match) {
        const key = `${mode}/${hubId}/${clusters.length}`;
        match = {
          key, hubId, name: stop.name, mode, ride: ridePoint,
          tangent: mode === "subway" ? undefined : lineTangentAt(line, ridePoint), terminal,
          lineIds: new Set([serviceId]), firstLineId: serviceId, firstStopId: stop.id, members: [],
        };
        clusters.push(match);
      } else {
        match.lineIds.add(serviceId);
        if (terminal) match.terminal = true;
      }
      match.members.push({ serviceId, stopId: stop.id, ...(reverseId && { reverseId }) });
    }
  }
  return clusters.sort((a, b) => {
    const aMajor = Number(a.terminal || a.lineIds.size >= 2);
    const bMajor = Number(b.terminal || b.lineIds.size >= 2);
    return bMajor - aMajor || a.key.localeCompare(b.key);
  });
}

/** Binds every underground stop on subway/train lines to its station's placed street-level entrance pose. */
export function bindUndergroundEntrances(
  network: ResolvedTransitNetwork,
  entrancePoseByHub: ReadonlyMap<string, Point3>,
  stopPoses: Map<string, Map<string, Point3>>,
): void {
  for (const line of network.lines) {
    if (line.mode !== "subway" && line.mode !== "train") continue;
    const serviceId = `line-${line.id}`;
    for (let i = 0; i < line.stops.length; i++) {
      const stop = line.stops[i]!;
      const hubId = line.hubIds[i]!;
      const pose = entrancePoseByHub.get(hubId);
      if (!pose) continue;
      if (!line.underground) {
        if (!line.layers?.length) continue;
        let bestD = Infinity, bestL = 0;
        for (let p = 0; p < line.points.length; p++) {
          const d = Math.hypot(line.points[p]![0] - stop.at[0], line.points[p]![1] - stop.at[1]);
          if (d < bestD) { bestD = d; bestL = line.layers[p] ?? 0; }
        }
        if (bestL >= 0) continue;
      }
      let lineMap = stopPoses.get(serviceId);
      if (!lineMap) stopPoses.set(serviceId, (lineMap = new Map()));
      lineMap.set(stop.id, pose);
      if (i > 0 && i < line.stops.length - 1) lineMap.set(`${stop.id}-r`, pose);
    }
  }
}

/** Encodes a freshly solved `RealTransitPlacement` into compact `BakedPlacedStops` for `transit.json`. */
export function packBakedStops(
  map: CityMap,
  network: ResolvedTransitNetwork,
  scale: number,
  placement: RealTransitPlacement,
  parkedCars: readonly number[] = [],
  doors: readonly Point2[] = [],
): BakedPlacedStops {
  const ordered = collectStopClusters(network);
  const entrances = network.entrances ?? [];
  const bySuffix = new Map<string, PlacedStop>();
  for (const s of placement.stops) bySuffix.set(s.key.replace(/^@(station|stop)\//, ""), s.placement);
  const encode = (p: PlacedStop | undefined): BakedPlacedStopEntry | null =>
    p ? [FORM_TO_CHAR[p.form], p.center[0], p.center[1], p.facing[0], p.facing[1], p.walkAt[0], p.walkAt[1]] : null;
  const stops: (BakedPlacedStopEntry | null)[] = [
    ...ordered.map((c) => encode(bySuffix.get(`${c.mode}/${c.key}`))),
    ...entrances.map((e) => encode(bySuffix.get(`${e.mode}/${e.id}`))),
  ];
  const stationEntrances: Record<string, [number, number]> = {};
  for (const [id, pt] of placement.stationEntrances) stationEntrances[id] = [pt[0], pt[1]];
  return {
    scale,
    cacheKey: realTransitCacheKey(network, scale),
    fingerprint: stopSolverFingerprint(map, network, scale, parkedCars, doors),
    stops,
    ...(Object.keys(stationEntrances).length && { entrances: stationEntrances }),
  };
}

/** Reconstructs `RealTransitPlacement` from `network.placedStops` when its full input fingerprint matches `map` and `network`. */
export function unpackBakedStops(
  map: CityMap,
  network: ResolvedTransitNetwork,
  scale: number,
  ordered: readonly RawStopCluster[],
  parkedCars: readonly number[] = [],
  doors: readonly Point2[] = [],
): RealTransitPlacement | undefined {
  const baked = network.placedStops;
  const entrances = network.entrances ?? [];
  if (!baked || baked.scale !== scale || baked.cacheKey !== realTransitCacheKey(network, scale)) return undefined;
  if (baked.stops.length !== ordered.length + entrances.length) return undefined;
  if (baked.fingerprint !== stopSolverFingerprint(map, network, scale, parkedCars)) return undefined;

  const stops: RealStopCluster[] = [];
  const stopPoses = new Map<string, Map<string, Point3>>();

  const parseRow = (row: BakedPlacedStopEntry): { form: StopForm; center: Point2; facing: Point2; walkAt: Point2 } | undefined => {
    const [fc, cx, cz, fx, fz, wx, wz] = row;
    const form = typeof fc === "string" ? CHAR_TO_FORM[fc] : undefined;
    if (!form || typeof cx !== "number" || typeof cz !== "number" || typeof fx !== "number" || typeof fz !== "number" || typeof wx !== "number" || typeof wz !== "number") return undefined;
    return { form, center: [cx, cz], facing: [fx, fz], walkAt: [wx, wz] };
  };

  for (let i = 0; i < ordered.length; i++) {
    const row = baked.stops[i];
    if (!row) continue;
    const parsed = parseRow(row);
    if (!parsed) return undefined;
    const { form, center, facing, walkAt } = parsed;
    const cluster = ordered[i]!;
    const finalId = `${form === "shelter" ? "@station/" : "@stop/"}${cluster.mode}/${cluster.key}`;
    const box: PlacedStopBox = { id: finalId, center, facing, ...stopFootprint(cluster.mode, form, scale) };
    const placed: PlacedStop = { id: finalId, mode: cluster.mode, center, facing, walkAt, ride: cluster.ride, form, box };
    stops.push({
      key: finalId, hubId: cluster.hubId, name: cluster.name, mode: cluster.mode,
      terminal: form === "shelter", lineId: cluster.firstLineId, stopId: cluster.firstStopId, placement: placed,
    });
    const pose: Point3 = [walkAt[0], WALK_Y, walkAt[1]];
    for (const member of cluster.members) {
      let lineMap = stopPoses.get(member.serviceId);
      if (!lineMap) stopPoses.set(member.serviceId, (lineMap = new Map()));
      lineMap.set(member.stopId, pose);
      if (member.reverseId) lineMap.set(member.reverseId, pose);
    }
  }

  if (entrances.length) {
    const hubByName = new Map<string, string>();
    for (const hub of network.hubs) hubByName.set(hub.name.toLowerCase(), hub.id);
    const entrancePoseByHub = new Map<string, Point3>();
    for (let i = 0; i < entrances.length; i++) {
      const row = baked.stops[ordered.length + i];
      if (!row) continue;
      const parsed = parseRow(row);
      if (!parsed) return undefined;
      const { form, center, facing, walkAt } = parsed;
      const entrance = entrances[i]!;
      const finalId = `${form === "entrance" ? "@station/" : "@stop/"}${entrance.mode}/${entrance.id}`;
      const box: PlacedStopBox = { id: finalId, center, facing, ...stopFootprint(entrance.mode, form, scale) };
      const placed: PlacedStop = { id: finalId, mode: entrance.mode, center, facing, walkAt, ride: entrance.at, form, box };
      const hubId = hubByName.get(entrance.name.toLowerCase()) ?? `hub-${entrance.id}`;
      stops.push({
        key: finalId, hubId, name: entrance.label ? `${entrance.name} (${entrance.label})` : entrance.name,
        mode: entrance.mode, terminal: form === "entrance", lineId: `entrance-${entrance.mode}`, stopId: entrance.id, placement: placed,
      });
      if (!entrancePoseByHub.has(hubId)) entrancePoseByHub.set(hubId, [walkAt[0], WALK_Y, walkAt[1]]);
    }
    bindUndergroundEntrances(network, entrancePoseByHub, stopPoses);
  }

  // If caller-specific building doors collide with any baked stop, fall back to a fresh solve with those doors noted.
  if (doors.length) {
    const dLim = STOP_DOOR_CLEARANCE + 0.02;
    for (const { placement: p } of stops) {
      const [cx, cz] = p.center, [nx, nz] = p.facing, { halfU, frontV, backV } = p.box;
      const reach = Math.hypot(halfU, Math.max(frontV, backV)) + dLim;
      for (const [dx, dz] of doors) {
        if (Math.hypot(dx - cx, dz - cz) > reach && Math.hypot(dx - p.walkAt[0], dz - p.walkAt[1]) > dLim) continue;
        const v = (dx - cx) * nx + (dz - cz) * nz, u = (dx - cx) * nz - (dz - cz) * nx;
        if (Math.abs(u) <= halfU + dLim && v >= -backV - dLim && v <= frontV + dLim) return undefined;
        if (Math.hypot(dx - p.walkAt[0], dz - p.walkAt[1]) < dLim) return undefined;
      }
    }
  }

  const stationEntrances = new Map<string, Point2>();
  for (const [id, pt] of Object.entries(baked.entrances ?? {})) stationEntrances.set(id, [pt[0] ?? 0, pt[1] ?? 0]);
  return { stops, stopPoses, stationEntrances };
}
