// Compact build-time storage and fast reconstruction of solved real-city transit stop placements.
// Pure layout geometry (no three.js, no DOM).
import type { CityMap } from "./city-map-data.ts";
import { WALK_Y } from "./city-map-levels.ts";
import { projectOnSegment } from "./city-map-plane.ts";
import { stopFootprint, type PlacedStopBox, type StopForm } from "./city-stop-clearance.ts";
import { normalize2, type PlacedStop } from "./city-stop-placement.ts";
import type { BakedPlacedStopEntry, BakedPlacedStops } from "./city-transit-format.ts";
import type { ResolvedTransitLine, ResolvedTransitNetwork } from "./city-transit-hubs.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

export interface RealStopCluster {
  key: string;
  hubId: string;
  name: string;
  mode: "bus" | "tram" | "subway" | "train";
  terminal: boolean;
  lineId: string;
  stopId: string;
  placement: PlacedStop;
}

export interface RealTransitPlacement {
  stops: RealStopCluster[];
  /** Waiting rider poses `[x, y, z]` keyed by `serviceId -> stopId` (both forward and `-r` reverse stops). */
  stopPoses: Map<string, Map<string, Point3>>;
  /** Where each baked underground station's street stairwell is drawn, keyed by entrance id (see `settleStationEntrances`). */
  stationEntrances: Map<string, Point2>;
}

export interface RawStopCluster {
  key: string;
  hubId: string;
  name: string;
  mode: "bus" | "tram" | "subway";
  ride: Point2;
  tangent?: Point2 | undefined;
  terminal: boolean;
  lineIds: Set<string>;
  firstLineId: string;
  firstStopId: string;
  members: { serviceId: string; stopId: string; reverseId?: string }[];
}

const FORM_TO_CHAR: Readonly<Record<StopForm, string>> = {
  shelter: "s", platform: "p", pole: "o", entrance: "e", wall: "w",
};
const CHAR_TO_FORM: Readonly<Record<string, StopForm>> = {
  s: "shelter", p: "platform", o: "pole", e: "entrance", w: "wall",
};

export const realTransitCacheKey = (network: ResolvedTransitNetwork, scale: number): string =>
  `${scale}:${network.lines.map((l) => l.id).join(",")}`;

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
          lineIds: new Set([serviceId]), firstLineId: serviceId, firstStopId: stop.id,
          members: [],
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
    buildings: map.buildings.length,
    ways: map.ways.length,
    rails: map.rails.length,
    trees: map.trees.length,
    outline: map.outline.length,
    stops,
    ...(Object.keys(stationEntrances).length && { entrances: stationEntrances }),
  };
}

/** Reconstructs `RealTransitPlacement` from `network.placedStops` when its fingerprint matches `map` and `network`. */
export function unpackBakedStops(
  map: CityMap,
  network: ResolvedTransitNetwork,
  scale: number,
  ordered: readonly RawStopCluster[],
): RealTransitPlacement | undefined {
  const baked = network.placedStops;
  const entrances = network.entrances ?? [];
  if (!baked || baked.scale !== scale || baked.cacheKey !== realTransitCacheKey(network, scale)) return undefined;
  if (baked.buildings !== map.buildings.length || baked.ways !== map.ways.length || baked.rails !== map.rails.length
    || baked.trees !== map.trees.length || baked.outline !== map.outline.length) return undefined;
  if (baked.stops.length !== ordered.length + entrances.length) return undefined;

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

  const stationEntrances = new Map<string, Point2>();
  for (const [id, pt] of Object.entries(baked.entrances ?? {})) stationEntrances.set(id, [pt[0] ?? 0, pt[1] ?? 0]);
  return { stops, stopPoses, stationEntrances };
}
