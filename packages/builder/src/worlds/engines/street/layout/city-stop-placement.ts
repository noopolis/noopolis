// Root-cause real-city transit stop placement solver: places shelters, platforms, poles and
// waiting spots on sidewalks or boarding islands facing the stopped vehicle lane, with clear
// space from all road lanes, tram/rail tracks, buildings, water, crossings, trees and other stops.
// Pure layout geometry (no three.js, no DOM).
import { CITY_UNIT } from "@noopolis/model";
import type { CityMap } from "./city-map-data.ts";
import {
  stopClearanceIndex, stopFootprint, STOP_MAX_BOARDING_REACH, STOP_ROAD_CLEARANCE, STOP_TRAM_CLEARANCE,
  type LocalObstacles, type PlacedStopBox, type StopClearanceIndex, type StopForm,
} from "./city-stop-clearance.ts";
import {
  localBehindHouse, localCrossesCorridor, localFootprintClear, localInBuilding, localOnCycleway, localOnPlatform, localPointBlocked, localTreePenalty,
} from "./city-stop-local.ts";
import { projectOnSegment } from "./city-map-plane.ts";
import { TRAM_BED_HALF } from "./city-map-way-width.ts";
import { inTheWay, STOP_VEHICLE_CLEARANCE } from "./city-stop-vehicle.ts";
import type { Point2 } from "./street-path-types.ts";

export interface StopPlacementRequest {
  id: string;
  mode: "bus" | "tram" | "train" | "subway";
  ride: Point2;
  /** Optional unit or unnormalized tangent along the lane/track the vehicle travels on. */
  tangent?: Point2 | undefined;
  /** Optional vector hinting which side of `ride` to prefer (e.g. `walk - ride`). */
  preferredSide?: Point2 | undefined;
  /** Optional sidewalk waiting point already bound on the walk graph to stay close to. */
  preferredWalk?: Point2 | undefined;
  /** Optional predicate requiring the stop's waiting spot to connect to the walk graph without crossing buildings. */
  canConnect?: ((walkAt: Point2) => boolean) | undefined;
  /** Optional explicit form preference (e.g. "entrance" for underground Metro/RER portals). */
  preferredForm?: StopForm | undefined;
  preferShelter: boolean;
  scale: number;
  /** As recordings of older builds have it: without a look at the buses and trams that pass. */
  old?: boolean | undefined;
  /** Only places in sight of the stop, with no house between them. */
  open?: boolean | undefined;
  y?: number | undefined;
}

export interface PlacedStop {
  id: string;
  mode: "bus" | "tram" | "train" | "subway";
  center: Point2;
  /** Unit vector pointing from the stop toward the vehicle lane (local +Z). */
  facing: Point2;
  /** Sidewalk waiting spot for boarding riders, clear of roads/rails/buildings/trees. */
  walkAt: Point2;
  ride: Point2;
  form: StopForm;
  box: PlacedStopBox;
}

/** How much closer than usual a sign and a waiting person may stand to a wall and to a passing bus where there is no room. */
export const AT_WALL = -0.11, PERSON_AT_WALL = -0.045;
/** Further than this from where it would stand without the buses and trams, a smaller form nearer by is better. */
const STAND_BACK = 1.6;
/** Still so much further away, a bus stop has its sign on the wall of a house at the stop, not further than this from it. */
const HANG = 3.5, HANG_REACH = 3, HANG_BESIDE = -0.06;
/** People wait within 4 m of their sign. */
export const SIGN_REACH = 4 / CITY_UNIT;

const ALONG_OFFSETS = [0, 1.0, -1.0, 2.2, -2.2, 3.6, -3.6, 5.2, -5.2, 7.0, -7.0];

export function normalize2(dx: number, dz: number): Point2 | undefined {
  const len = Math.hypot(dx, dz);
  return len > 1e-6 ? [dx / len, dz / len] : undefined;
}

function resolveTangent(index: StopClearanceIndex, req: StopPlacementRequest): { tangent: Point2; roadHalf: number } {
  const given = req.tangent ? normalize2(req.tangent[0], req.tangent[1]) : undefined;
  const road = index.nearestRoad(req.ride[0], req.ride[1]);
  if (req.mode !== "bus" && req.mode !== "subway") {
    const rail = index.nearestRail(req.ride[0], req.ride[1], req.mode === "tram" ? "tram" : "rail");
    if (given) return { tangent: given, roadHalf: road?.half ?? 1.0 };
    if (rail) return { tangent: rail.tangent, roadHalf: road?.half ?? 1.0 };
  }
  if (given) return { tangent: given, roadHalf: road?.half ?? 1.1 };
  if (road) return { tangent: road.tangent, roadHalf: road.half };
  const side = req.preferredSide ? normalize2(req.preferredSide[0], req.preferredSide[1]) : undefined;
  if (side) return { tangent: [side[1], -side[0]], roadHalf: 1.1 };
  return { tangent: [1, 0], roadHalf: 1.1 };
}

function chooseWaitingSpot(
  local: LocalObstacles,
  center: Point2,
  facing: Point2,
  form: StopForm,
  scale: number,
  canConnect?: (walkAt: Point2) => boolean,
  strict = true,
): Point2 | undefined {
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
    : form === "entrance"
      ? [
          [cx + nx * 0.65 * scale, cz + nz * 0.65 * scale],
          [cx + tx * 1.15 * scale, cz + tz * 1.15 * scale],
          [cx - tx * 1.15 * scale, cz - tz * 1.15 * scale],
          [cx + nx * 0.45 * scale, cz + nz * 0.45 * scale],
          center,
        ]
      : [
          [cx + nx * 0.20 * scale, cz + nz * 0.20 * scale],
          [cx + nx * 0.05 * scale, cz + nz * 0.05 * scale],
          center,
        ];
  for (const p of candidates) {
    if (!localPointBlocked(local, p[0], p[1], 0, 0, strict) && (!canConnect || canConnect(p))) return p;
  }
  return canConnect ? undefined : center;
}

interface Candidate {
  center: Point2;
  facing: Point2;
  walkAt: Point2;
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
  const baseMin = form === "entrance"
    ? 0
    : req.mode === "subway"
      ? 0.35
      : req.mode === "bus"
        ? Math.max(0.75, roadHalf + STOP_ROAD_CLEARANCE) + fp.frontV
        : TRAM_BED_HALF + STOP_TRAM_CLEARANCE + fp.frontV;
  const startD = form === "entrance" ? 0 : req.mode === "subway" ? 0.35 : Math.max(0.65 + fp.frontV, baseMin - 0.45);
  const maxReach = STOP_MAX_BOARDING_REACH - 0.35;

  const strict = !req.old;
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
        if (!localFootprintClear(local, box, placed, 0.02, 0.02, strict)) continue;
        const walkAt = chooseWaitingSpot(local, center, facing, form, req.scale, req.canConnect, strict);
        if (!walkAt || req.open && localBehindHouse(local, walkAt, req.ride)) continue;

        const treePen = localTreePenalty(local, center[0], center[1]);
        const cycle = !strict && localOnCycleway(local, center[0], center[1]);
        const crosses = localCrossesCorridor(local, center, req.ride, req.mode);
        let score = dist + sidePenalty + treePen;
        if (req.preferredWalk) score += Math.hypot(center[0] - req.preferredWalk[0], center[1] - req.preferredWalk[1]) * 0.6;
        if (localOnPlatform(local, center[0], center[1])) score -= 0.6;
        if (cycle) score += 0.9;
        if (crosses) score += 2.2;
        if (!best || score < best.score) best = { center, facing, walkAt, box, score, dist };
        // Keep scanning further from the lane while this candidate carries a tree, corridor-crossing or cycleway penalty.
        if (!cycle && !crosses && treePen === 0 && !req.preferredWalk) break;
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
  const strict = !req.old;
  let best: Candidate | undefined;
  for (let r = 0.9; r <= maxReach; r += 0.4) {
    if (best && r >= best.score) break;
    for (let k = 0; k < 24; k++) {
      const angle = (k * Math.PI * 2) / 24;
      const ox = Math.cos(angle), oz = Math.sin(angle);
      const center: Point2 = [req.ride[0] + ox * r, req.ride[1] + oz * r];
      const facing: Point2 = [-ox, -oz];
      const box: PlacedStopBox = { id: req.id, center, facing, ...fp };
      if (!localFootprintClear(local, box, placed, 0.02, 0.02, strict)) continue;
      const walkAt = chooseWaitingSpot(local, center, facing, "pole", req.scale, req.canConnect, strict);
      if (!walkAt || req.open && localBehindHouse(local, walkAt, req.ride)) continue;
      let score = r + localTreePenalty(local, center[0], center[1]);
      if (!strict && localOnCycleway(local, center[0], center[1])) score += 0.8;
      if (!best || score < best.score) best = { center, facing, walkAt, box, score, dist: r };
    }
  }
  return best;
}

type Chosen = { form: StopForm; cand: Candidate } | undefined;

function choose(local: LocalObstacles, req: StopPlacementRequest, tangent: Point2, roadHalf: number, nearPlaced: readonly PlacedStopBox[]): Chosen {
  let chosen: Chosen;
  if (req.preferredForm === "entrance") {
    const entrance = searchForm(local, req, tangent, roadHalf, "entrance", nearPlaced);
    if (entrance && entrance.dist <= 8.5) {
      chosen = { form: "entrance", cand: entrance };
    } else {
      const pole = searchForm(local, req, tangent, roadHalf, "pole", nearPlaced);
      if (pole) chosen = { form: "pole", cand: pole };
      else if (entrance) chosen = { form: "entrance", cand: entrance };
    }
  } else if (req.preferShelter) {
    const shelter = searchForm(local, req, tangent, roadHalf, "shelter", nearPlaced);
    if (shelter && shelter.dist <= 8.0) {
      chosen = { form: "shelter", cand: shelter };
    } else {
      const fallbackForms: StopForm[] = req.mode === "bus" || req.mode === "subway" ? ["pole"] : ["platform", "pole"];
      for (const form of fallbackForms) {
        const cand = searchForm(local, req, tangent, roadHalf, form, nearPlaced);
        if (cand) { chosen = { form, cand }; break; }
      }
      if (!chosen && shelter) chosen = { form: "shelter", cand: shelter };
    }
  } else {
    const forms: StopForm[] = req.mode === "bus" || req.mode === "subway" ? ["pole"] : ["platform", "pole"];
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
  return chosen;
}

/** A sign flat against the wall and people beside it, for a street that a bus fills but for a narrow strip. */
function searchWall(local: LocalObstacles, req: StopPlacementRequest, [tx, tz]: Point2, placed: readonly PlacedStopBox[]): Candidate | undefined {
  const fp = stopFootprint(req.mode, "pole", req.scale);
  let best: Candidate | undefined;
  for (const sign of [1, -1]) for (let k = 0; k <= 28; k++) {
    const u = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.5;
    for (let d = 0.5; d <= 4 && Math.hypot(u, d) < (best?.dist ?? Infinity); d += 0.04) {
      const facing: Point2 = [tz * sign, -tx * sign], center: Point2 = [req.ride[0] + tx * u - facing[0] * d, req.ride[1] + tz * u - facing[1] * d];
      const box: PlacedStopBox = { id: req.id, center, facing, ...fp };
      if (!localFootprintClear(local, box, placed, 0, AT_WALL)) continue;
      const beside = [0.45, -0.45, 0.8, -0.8].flatMap((along) => [0, 0.08, -0.08].map((over): Point2 =>
        [center[0] + tx * along * req.scale + facing[0] * over, center[1] + tz * along * req.scale + facing[1] * over]));
      const walkAt = beside.find((p) => !localPointBlocked(local, p[0], p[1], 0, PERSON_AT_WALL) && (!req.canConnect || req.canConnect(p)));
      if (walkAt) best = { center, facing, walkAt, box, score: Math.hypot(u, d), dist: Math.hypot(u, d) };
    }
  }
  return best;
}

/** Whether people at `at` wait at a sign at `sign`: close to it, and no bus or tram passes between them. */
function atSign(local: LocalObstacles, sign: Point2, at: Point2): boolean {
  const dx = at[0] - sign[0], dz = at[1] - sign[1], far = Math.hypot(dx, dz), steps = Math.ceil(far / 0.1);
  if (far > SIGN_REACH) return false;
  for (let i = 1; i < steps; i++) if (local.vehicles.some((v) => inTheWay(v, sign[0] + dx * i / steps, sign[1] + dz * i / steps, -STOP_VEHICLE_CLEARANCE))) return false;
  return true;
}

/** The place nearest to `goal` for a flat sign on a house wall, where the buses leave no room for a pole: clear beside them and at the people at `at`. */
function hangOnWall(local: LocalObstacles, req: StopPlacementRequest, at: Point2, goal: Point2): Candidate | undefined {
  const fp = stopFootprint(req.mode, "wall", req.scale), [rx, rz] = goal;
  let best: Candidate | undefined;
  for (const { rings: [ring] } of local.buildings) for (let i = 0; ring && i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!, length = Math.hypot(b[0] - a[0], b[1] - a[1]), end = fp.halfU + 0.1;
    if (length < end * 2 || projectOnSegment(goal, a, b).distance > HANG_REACH) continue;
    const tx = (b[0] - a[0]) / length, tz = (b[1] - a[1]) / length, toward = (rx - a[0]) * -tz + (rz - a[1]) * tx < 0 ? -1 : 1;
    const facing: Point2 = [-tz * toward, tx * toward];
    for (let along = end; along <= length - end; along += 0.1) {
      const center: Point2 = [a[0] + tx * along, a[1] + tz * along], dist = Math.hypot(center[0] - rx, center[1] - rz);
      // It shows its face there, not only its edge.
      if ((rx - center[0]) * facing[0] + (rz - center[1]) * facing[1] < dist * 0.4) continue;
      if (dist > Math.min(HANG_REACH, (best?.dist ?? Infinity) - 1e-6)) continue;
      const corners = [-fp.halfU, 0, fp.halfU].map((u): Point2 => [center[0] + tx * u + facing[0] * fp.frontV, center[1] + tz * u + facing[1] * fp.frontV]);
      if (local.doors.some((d) => Math.hypot(center[0] - d[0], center[1] - d[1]) < 0.55)) continue;
      if (local.vehicles.some((vehicle) => corners.some(([x, z]) => inTheWay(vehicle, x, z, HANG_BESIDE)))) continue;
      // In sight: no other house between them.
      if ([0.1, 0.3, 0.5, 0.7, 0.9].some((t) => localInBuilding(local, corners[1]![0] + (rx - corners[1]![0]) * t, corners[1]![1] + (rz - corners[1]![1]) * t))) continue;
      if (!atSign(local, center, at)) continue;
      best = { center, facing, walkAt: at, box: { id: req.id, center, facing, ...fp }, score: dist, dist };
    }
  }
  return best;
}

/** Whether no bus or tram passes between somebody at `at` and the nearest house: not the middle of a street between two lanes. */
function onWallSide(local: LocalObstacles, at: Point2): boolean {
  let near = Infinity, wall: Point2 = at;
  for (const { rings } of local.buildings) for (const ring of rings) for (let i = 0; i < ring.length; i++) {
    const { distance, at: foot } = projectOnSegment(at, ring[i]!, ring[(i + 1) % ring.length]!);
    if (distance < near) { near = distance; wall = foot; }
  }
  return ![0.2, 0.4, 0.6, 0.8].some((t) => local.vehicles.some((v) => inTheWay(v, at[0] + (wall[0] - at[0]) * t, at[1] + (wall[1] - at[1]) * t, PERSON_AT_WALL)));
}

/** The nearest place in sight of the stop where a person has room, for people whose sign leaves none beside it. */
function openWaitingSpot(local: LocalObstacles, ride: Point2): Point2 | undefined {
  for (let r = 0.6; r <= STOP_MAX_BOARDING_REACH; r += 0.2) for (let k = 0; k < 48; k++) {
    const angle = (k * Math.PI) / 24, at: Point2 = [ride[0] + Math.cos(angle) * r, ride[1] + Math.sin(angle) * r];
    if (!localPointBlocked(local, at[0], at[1], 0, PERSON_AT_WALL) && !localBehindHouse(local, at, ride) && onWallSide(local, at)) return at;
  }
  return undefined;
}

/** A pole beside people who wait at `at`. */
function poleBeside(local: LocalObstacles, req: StopPlacementRequest, at: Point2, placed: readonly PlacedStopBox[]): Candidate | undefined {
  const fp = stopFootprint(req.mode, "pole", req.scale), dist = Math.hypot(at[0] - req.ride[0], at[1] - req.ride[1]);
  for (const far of [0.45, 0.8]) for (let k = 0; k < 16; k++) {
    const angle = (k * Math.PI) / 8, center: Point2 = [at[0] + Math.cos(angle) * far * req.scale, at[1] + Math.sin(angle) * far * req.scale];
    const facing = normalize2(req.ride[0] - center[0], req.ride[1] - center[1])!, box: PlacedStopBox = { id: req.id, center, facing, ...fp };
    if (localFootprintClear(local, box, placed, 0, AT_WALL)) return { center, facing, walkAt: at, box, score: dist, dist };
  }
  return undefined;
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

  const find = (around: LocalObstacles) => (req.old || req.mode === "subway" ? undefined : choose(around, { ...req, open: true }, tangent, roadHalf, nearPlaced)) ?? choose(around, req, tangent, roadHalf, nearPlaced);
  const free = find({ ...local, vehicles: [], vehicleGrid: undefined });
  let chosen = free;
  const hidden = (at: Candidate) => req.mode !== "subway" && localBehindHouse(local, at.walkAt, req.ride);
  if (free && !req.old && (hidden(free.cand) || !localFootprintClear(local, free.cand.box, nearPlaced) || localPointBlocked(local, free.cand.walkAt[0], free.cand.walkAt[1]))) {
    // A bus or a tram comes through there. It stands further back, or smaller, but not far from its stop.
    chosen = find(local);
    const most = free.cand.dist + STAND_BACK;
    for (const form of ["platform", "pole"] as const) {
      if (chosen && chosen.cand.dist <= most || req.mode === "bus" && form === "platform" || req.preferredForm) continue;
      const cand = searchForm(local, req, tangent, roadHalf, form, nearPlaced);
      if (cand && cand.dist < (chosen?.cand.dist ?? Infinity) - 1) chosen = { form, cand };
    }
    const wall = !req.preferredForm && !(chosen && chosen.cand.dist <= most) && searchWall(local, req, tangent, nearPlaced);
    if (wall && wall.dist < (chosen?.cand.dist ?? Infinity) - 1) chosen = { form: "pole", cand: wall };
    if (chosen && (chosen.cand.dist > free.cand.dist + HANG || hidden(chosen.cand))) {
      // The people wait where there is room for them, and their sign hangs or stands beside them.
      const open = hidden(chosen.cand) && openWaitingSpot(local, req.ride), at = open || chosen.cand.walkAt;
      const hung = req.mode === "bus" && hangOnWall(local, req, at, req.ride), pole = !hung && open && poleBeside(local, req, open, nearPlaced);
      const wall = hung || !pole && open && req.mode === "bus" && hangOnWall(local, req, open, open);
      if (wall || pole) chosen = wall ? { form: "wall", cand: wall } : { form: "pole", cand: pole as Candidate };
    }
  }
  if (!chosen) return undefined;

  const { form, cand } = chosen;
  return { id: req.id, mode: req.mode, center: cand.center, facing: cand.facing, walkAt: cand.walkAt, ride: req.ride, form, box: cand.box };
}
