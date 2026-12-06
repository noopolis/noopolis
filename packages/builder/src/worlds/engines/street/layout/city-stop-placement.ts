// Root-cause real-city transit stop placement solver: places shelters, platforms, poles and
// waiting spots on sidewalks or boarding islands facing the stopped vehicle lane, with clear
// space from all road lanes, tram/rail tracks, buildings, water, crossings and other stops.
// Pure layout geometry (no three.js, no DOM).
import { finishSteps, type WorkSteps } from "../../../contract/steps.ts";
import type { CityMap } from "./city-map-data.ts";
import { WALK_Y } from "./city-map-levels.ts";
import { projectOnSegment } from "./city-map-plane.ts";
import type { ResolvedTransitLine, ResolvedTransitNetwork } from "./city-transit-hubs.ts";
import {
  localCrossesCorridor, localFootprintClear, localOnCycleway, localOnPlatform, localPointBlocked,
  localTreePenalty, stopClearanceIndex, stopClearanceIndexInSteps, stopFootprint, STOP_MAX_BOARDING_REACH,
  STOP_ROAD_CLEARANCE, STOP_TRAM_CLEARANCE, type LocalObstacles, type PlacedStopBox, type StopClearanceIndex,
  type StopForm,
} from "./city-stop-clearance.ts";
import { TRAM_BED_HALF } from "./city-map-way-width.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

export interface StopPlacementRequest {
  id: string;
  mode: "bus" | "tram" | "train";
  ride: Point2;
  /** Optional unit or unnormalized tangent along the lane/track the vehicle travels on. */
  tangent?: Point2 | undefined;
  /** Optional vector hinting which side of `ride` to prefer (e.g. `walk - ride`). */
  preferredSide?: Point2 | undefined;
  /** Optional sidewalk waiting point already bound on the walk graph to stay close to. */
  preferredWalk?: Point2 | undefined;
  preferShelter: boolean;
  scale: number;
  y?: number | undefined;
}

export interface PlacedStop {
  id: string;
  mode: "bus" | "tram" | "train";
  center: Point2;
  /** Unit vector pointing from the stop toward the vehicle lane (local +Z). */
  facing: Point2;
  /** Sidewalk waiting spot for boarding riders, clear of roads/rails/buildings. */
  walkAt: Point2;
  ride: Point2;
  form: StopForm;
  box: PlacedStopBox;
}

export interface RealStopCluster {
  key: string;
  hubId: string;
  name: string;
  mode: "bus" | "tram";
  terminal: boolean;
  lineId: string;
  stopId: string;
  placement: PlacedStop;
}

export interface RealTransitPlacement {
  stops: RealStopCluster[];
  /** Waiting rider poses `[x, y, z]` keyed by `serviceId -> stopId` (both forward and `-r` reverse stops). */
  stopPoses: Map<string, Map<string, Point3>>;
}

const ALONG_OFFSETS = [0, 1.0, -1.0, 2.2, -2.2, 3.6, -3.6, 5.2, -5.2, 7.0, -7.0];

function normalize(dx: number, dz: number): Point2 | undefined {
  const len = Math.hypot(dx, dz);
  return len > 1e-6 ? [dx / len, dz / len] : undefined;
}

function resolveTangent(index: StopClearanceIndex, req: StopPlacementRequest): { tangent: Point2; roadHalf: number } {
  const given = req.tangent ? normalize(req.tangent[0], req.tangent[1]) : undefined;
  const road = index.nearestRoad(req.ride[0], req.ride[1]);
  if (req.mode !== "bus") {
    const rail = index.nearestRail(req.ride[0], req.ride[1], req.mode === "tram" ? "tram" : "rail");
    if (given) return { tangent: given, roadHalf: road?.half ?? 1.0 };
    if (rail) return { tangent: rail.tangent, roadHalf: road?.half ?? 1.0 };
  }
  if (given) return { tangent: given, roadHalf: road?.half ?? 1.1 };
  if (road) return { tangent: road.tangent, roadHalf: road.half };
  const side = req.preferredSide ? normalize(req.preferredSide[0], req.preferredSide[1]) : undefined;
  if (side) return { tangent: [side[1], -side[0]], roadHalf: 1.1 };
  return { tangent: [1, 0], roadHalf: 1.1 };
}

function chooseWaitingSpot(
  local: LocalObstacles,
  center: Point2,
  facing: Point2,
  form: StopForm,
  scale: number,
): Point2 {
  const [cx, cz] = center, [nx, nz] = facing;
  const tx = nz, tz = -nx;
  const candidates: Point2[] = form === "pole"
    ? [
        [cx + tx * 0.45 * scale, cz + tz * 0.45 * scale],
        [cx - tx * 0.45 * scale, cz - tz * 0.45 * scale],
        [cx + nx * 0.28 * scale, cz + nz * 0.28 * scale],
        [cx - nx * 0.28 * scale, cz - nz * 0.28 * scale],
        center,
      ]
    : [
        [cx + nx * 0.20 * scale, cz + nz * 0.20 * scale],
        [cx + nx * 0.05 * scale, cz + nz * 0.05 * scale],
        center,
      ];
  for (const p of candidates) {
    if (!localPointBlocked(local, p[0], p[1], 0)) return p;
  }
  return center;
}

interface Candidate {
  center: Point2;
  facing: Point2;
  box: PlacedStopBox;
  score: number;
  dist: number;
}

function searchForm(
  local: LocalObstacles,
  req: StopPlacementRequest,
  tangent: Point2,
  roadHalf: number,
  form: StopForm,
  placed: readonly PlacedStopBox[],
): Candidate | undefined {
  const fp = stopFootprint(req.mode, form, req.scale);
  const [tx, tz] = tangent;
  let sideX = -tz, sideZ = tx;
  if (req.preferredSide) {
    const dot = req.preferredSide[0] * sideX + req.preferredSide[1] * sideZ;
    if (dot < -1e-4) { sideX = -sideX; sideZ = -sideZ; }
  }
  const baseMin = req.mode === "bus"
    ? Math.max(0.75, roadHalf + STOP_ROAD_CLEARANCE) + fp.frontV
    : TRAM_BED_HALF + STOP_TRAM_CLEARANCE + fp.frontV;
  const startD = Math.max(0.65 + fp.frontV, baseMin - 0.45);
  const maxReach = STOP_MAX_BOARDING_REACH - 0.35;

  let best: Candidate | undefined;
  for (const sideIdx of [0, 1] as const) {
    const sign = sideIdx === 0 ? 1 : -1;
    const ox = sideX * sign, oz = sideZ * sign;
    const facing: Point2 = [-ox, -oz];
    const sidePenalty = sideIdx === 0 ? 0 : 1.1;

    for (const u of ALONG_OFFSETS) {
      if (Math.abs(u) > maxReach) continue;
      if (best && Math.hypot(u, startD) + sidePenalty - 0.6 >= best.score) continue;
      for (let d = startD; d <= maxReach; d += 0.35) {
        const dist = Math.hypot(u, d);
        if (dist > maxReach) break;
        if (best && dist + sidePenalty - 0.6 >= best.score) break;
        const center: Point2 = [req.ride[0] + tx * u + ox * d, req.ride[1] + tz * u + oz * d];
        const box: PlacedStopBox = { id: req.id, center, facing, ...fp };
        if (!localFootprintClear(local, box, placed)) continue;

        let score = dist + sidePenalty + localTreePenalty(local, center[0], center[1]);
        if (req.preferredWalk) score += Math.hypot(center[0] - req.preferredWalk[0], center[1] - req.preferredWalk[1]) * 0.6;
        if (localOnPlatform(local, center[0], center[1])) score -= 0.6;
        const cycle = localOnCycleway(local, center[0], center[1]);
        if (cycle) score += 0.9;
        if (localCrossesCorridor(local, center, req.ride, req.mode)) score += 2.2;
        if (!best || score < best.score) best = { center, facing, box, score, dist };
        if (!cycle && !req.preferredWalk) break;
      }
    }
  }
  return best;
}

function searchRadialPole(
  local: LocalObstacles,
  req: StopPlacementRequest,
  placed: readonly PlacedStopBox[],
): Candidate | undefined {
  const fp = stopFootprint(req.mode, "pole", req.scale);
  const maxReach = STOP_MAX_BOARDING_REACH - 0.35;
  let best: Candidate | undefined;
  for (let r = 0.9; r <= maxReach; r += 0.4) {
    if (best && r >= best.score) break;
    for (let k = 0; k < 24; k++) {
      const angle = (k * Math.PI * 2) / 24;
      const ox = Math.cos(angle), oz = Math.sin(angle);
      const center: Point2 = [req.ride[0] + ox * r, req.ride[1] + oz * r];
      const facing: Point2 = [-ox, -oz];
      const box: PlacedStopBox = { id: req.id, center, facing, ...fp };
      if (!localFootprintClear(local, box, placed)) continue;
      let score = r;
      if (localOnCycleway(local, center[0], center[1])) score += 0.8;
      if (!best || score < best.score) best = { center, facing, box, score, dist: r };
    }
  }
  return best;
}

/** Finds a clear sidewalk or boarding-island placement for a transit stop on a real-city map. */
export function placeStopOnMap(
  map: CityMap,
  req: StopPlacementRequest,
  placed: readonly PlacedStopBox[],
): PlacedStop | undefined {
  const index = stopClearanceIndex(map);
  const { tangent, roadHalf } = resolveTangent(index, req);
  const local = index.localObstacles(req.ride, STOP_MAX_BOARDING_REACH + 2.5);
  const nearPlaced = placed.filter((b) =>
    Math.hypot(b.center[0] - req.ride[0], b.center[1] - req.ride[1]) <= STOP_MAX_BOARDING_REACH + 6);

  let chosen: { form: StopForm; cand: Candidate } | undefined;
  if (req.preferShelter) {
    const shelter = searchForm(local, req, tangent, roadHalf, "shelter", nearPlaced);
    if (shelter && shelter.dist <= 8.0) {
      chosen = { form: "shelter", cand: shelter };
    } else {
      const fallbackForms: StopForm[] = req.mode === "bus" ? ["pole"] : ["platform", "pole"];
      for (const form of fallbackForms) {
        const cand = searchForm(local, req, tangent, roadHalf, form, nearPlaced);
        if (cand) { chosen = { form, cand }; break; }
      }
      if (!chosen && shelter) chosen = { form: "shelter", cand: shelter };
    }
  } else {
    const forms: StopForm[] = req.mode === "bus" ? ["pole"] : ["platform", "pole"];
    for (const form of forms) {
      const cand = searchForm(local, req, tangent, roadHalf, form, nearPlaced);
      if (cand && (form === "pole" || cand.dist <= 6.5)) {
        chosen = { form, cand };
        break;
      }
    }
    if (!chosen) {
      const pole = searchForm(local, req, tangent, roadHalf, "pole", nearPlaced);
      if (pole) chosen = { form: "pole", cand: pole };
    }
  }

  if (!chosen) {
    const radial = searchRadialPole(local, req, nearPlaced);
    if (radial) chosen = { form: "pole", cand: radial };
  }
  if (!chosen) return undefined;

  const { form, cand } = chosen;
  const walkAt = chooseWaitingSpot(local, cand.center, cand.facing, form, req.scale);
  return {
    id: req.id,
    mode: req.mode,
    center: cand.center,
    facing: cand.facing,
    walkAt,
    ride: req.ride,
    form,
    box: cand.box,
  };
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
  return normalize(b[0] - a[0], b[1] - a[1]);
}

const realCache = new WeakMap<CityMap, Map<string, RealTransitPlacement>>();

/**
 * Deduplicates and solves clean sidewalk/island stop placements for every surface bus and tram stop
 * in a baked real-city transit network (`transit.json`), returning placed stops and waiting poses.
 */
export function resolveRealTransitStops(
  map: CityMap,
  network: ResolvedTransitNetwork,
  scale: number,
): RealTransitPlacement {
  return finishSteps(resolveRealTransitStopsInSteps(map, network, scale));
}

/** Stepped version of `resolveRealTransitStops` yielding every few stops so mounting never creates a long task. */
export function* resolveRealTransitStopsInSteps(
  map: CityMap,
  network: ResolvedTransitNetwork,
  scale: number,
): WorkSteps<RealTransitPlacement> {
  const cacheKey = `${scale}:${network.lines.map((l) => l.id).join(",")}`;
  const hit = realCache.get(map)?.get(cacheKey);
  if (hit) return hit;

  yield* stopClearanceIndexInSteps(map);
  yield;

  interface RawCluster {
    key: string;
    hubId: string;
    name: string;
    mode: "bus" | "tram";
    ride: Point2;
    tangent?: Point2 | undefined;
    terminal: boolean;
    lineIds: Set<string>;
    firstLineId: string;
    firstStopId: string;
    members: { serviceId: string; stopId: string; reverseId?: string }[];
  }

  const clusters: RawCluster[] = [];
  for (const line of network.lines) {
    if (line.underground || (line.mode !== "bus" && line.mode !== "tram")) continue;
    const serviceId = `line-${line.id}`;
    const mode = line.mode;
    for (let i = 0; i < line.stops.length; i++) {
      const stop = line.stops[i]!;
      const hubId = line.hubIds[i]!;
      const terminal = i === 0 || i === line.stops.length - 1;
      const reverseId = i > 0 && i < line.stops.length - 1 ? `${stop.id}-r` : undefined;
      let match = clusters.find((c) => {
        if (c.mode !== mode) return false;
        const dist = Math.hypot(c.ride[0] - stop.at[0], c.ride[1] - stop.at[1]);
        return dist <= 10 || (c.hubId === hubId && dist <= 16);
      });
      if (!match) {
        const key = `${mode}/${hubId}/${clusters.length}`;
        match = {
          key, hubId, name: stop.name, mode, ride: stop.at,
          tangent: lineTangentAt(line, stop.at), terminal,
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

  const ordered = [...clusters].sort((a, b) => {
    const aMajor = Number(a.terminal || a.lineIds.size >= 2);
    const bMajor = Number(b.terminal || b.lineIds.size >= 2);
    return bMajor - aMajor || a.key.localeCompare(b.key);
  });

  const placedBoxes: PlacedStopBox[] = [];
  const stops: RealStopCluster[] = [];
  const stopPoses = new Map<string, Map<string, Point3>>();

  for (let i = 0; i < ordered.length; i++) {
    if (i > 0 && i % 6 === 0) yield;
    const cluster = ordered[i]!;
    const preferShelter = cluster.terminal || cluster.lineIds.size >= 2;
    const id = `${preferShelter ? "@station/" : "@stop/"}${cluster.mode}/${cluster.key}`;
    const placed = placeStopOnMap(map, {
      id,
      mode: cluster.mode,
      ride: cluster.ride,
      tangent: cluster.tangent,
      preferShelter,
      scale,
      y: WALK_Y,
    }, placedBoxes);
    if (!placed) continue;

    const finalId = `${placed.form === "shelter" ? "@station/" : "@stop/"}${cluster.mode}/${cluster.key}`;
    placed.id = finalId;
    placed.box.id = finalId;
    placedBoxes.push(placed.box);
    stops.push({
      key: finalId,
      hubId: cluster.hubId,
      name: cluster.name,
      mode: cluster.mode,
      terminal: placed.form === "shelter",
      lineId: cluster.firstLineId,
      stopId: cluster.firstStopId,
      placement: placed,
    });
    const pose: Point3 = [placed.walkAt[0], WALK_Y, placed.walkAt[1]];
    for (const member of cluster.members) {
      let lineMap = stopPoses.get(member.serviceId);
      if (!lineMap) stopPoses.set(member.serviceId, (lineMap = new Map()));
      lineMap.set(member.stopId, pose);
      if (member.reverseId) lineMap.set(member.reverseId, pose);
    }
  }

  const result: RealTransitPlacement = { stops, stopPoses };
  let byKey = realCache.get(map);
  if (!byKey) realCache.set(map, (byKey = new Map()));
  byKey.set(cacheKey, result);
  return result;
}
