// Pure, view-only, deterministic crowd placement for drawing unrecorded Simfile cohort members
// inside the current camera frustum. Never imports simulation, runtime, ledger, DOM or three.js,
// so camera moves can never influence simulation outcomes or session digests.
import { finishSteps, type WorkSteps } from "../../../core/index.ts";
import { inGroundView, outOfGroundView, pointInRing, type GroupColorKey } from "../../../shared/layout/index.ts";
import {
  buildCrowdWalkIndex, crowdHalfWidth, nearestWalkCorridor,
  type CorridorBounds, type CrowdDistrict, type CrowdGroupBand, type CrowdPlaceArea, type CrowdSnapshot, type CrowdWalkIndex, type WalkPolyline,
} from "./street-crowd-index.ts";
import { polylineLinkLoads } from "./street-crowd-links.ts";
import { groupFormationOffset } from "./street-group-formation.ts";
import { CROWD_REACH, placeLanes, spreadLoads, type CrowdTour, type LanePoint } from "./street-crowd-lanes.ts";
import { COMPANY } from "./street-crowd-places.ts";
import { othersAlong, type Standing } from "./street-crowd-others.ts";
import { crowdId, draw, hashString, increment, mixSeed } from "./street-crowd-random.ts";
import type { CrowdRoom } from "./street-crowd-room.ts";
import { busyAt, unitsPerCrowdStep } from "./street-walk-pace.ts";

export { buildCrowdWalkIndex, crowdHalfWidth, nearestWalkCorridor };
export type { CorridorBounds, CrowdDistrict, CrowdGroupBand, CrowdPlaceArea, CrowdSnapshot, CrowdWalkIndex, WalkPolyline };

export interface VisibleCrowdInput {
  readonly index: CrowdWalkIndex;
  readonly bounds: readonly [minX: number, maxX: number, minZ: number, maxZ: number];
  /** The ground in view inside `bounds` (`visibleGroundEdges`): paths and walkers off it are skipped before they are placed. */
  readonly view?: ArrayLike<number> | undefined;
  readonly crowd: CrowdSnapshot;
  /** Cohort members already moving in `frame.agents`, subtracted from `crowd.travelling`. */
  readonly recordedMoving: number;
  readonly seed: string;
  /** The view's crowd clock (`crowdClock`): five simulated seconds a step. */
  readonly renderTick: number;
  readonly residentScale: number;
  /** Walkers per walk link from the live frame (`LiveFrame.walkLinks`): the crowd is drawn along these first. */
  readonly walkLinks?: ArrayLike<number> | undefined;
  /** Opened cutaway building area so resting indoor crowd appears on its open floor. */
  readonly openCutaway?: CrowdPlaceArea | undefined;
  /** Where a building stands: nobody spreads over a square, or across a path, into its walls. */
  readonly wallBlocked?: ((x: number, z: number) => boolean) | undefined;
  /** The free ground of a real city's walks (street-crowd-room.ts): people use all of it, each on a line of their own. */
  readonly room?: CrowdRoom | undefined;
  /** Everyone else in the street: the crowd gives them room. */
  readonly others?: readonly Standing[] | undefined;
  /** The minute of the day: a busy street is not equally full at every hour. */
  readonly minute?: number | undefined;
  /** Where the viewer stands: the ground round it is worked out first. */
  readonly eye?: ArrayLike<number> | undefined;
  /** Share of anonymous pavement parties to show when they are only dots. */
  readonly share?: number | undefined;
  readonly walks?: Map<string, LanePoint> | undefined;
  readonly maxTotal?: number | undefined;
  readonly maxPerPlace?: number | undefined;
  /**
   * Called once per placed walker. `pose` holds its x, y, z, heading and stride and is the same array every call,
   * so read it before returning: a number handed to a function call each is a heap number, five per walker.
   */
  readonly emit: (
    pose: Float64Array,
    group: GroupColorKey,
    id: string,
    moving: boolean,
    groupSize?: number,
    guide?: boolean,
    child?: boolean,
  ) => void;
}

/** How far round the viewer, in scene units, the ground is worked out before the rest. */
const FIRST = 25;
const DEFAULT_MAX_TOTAL = 5000;
const DEFAULT_MAX_PER_PLACE = 240;
const DEFAULT_GROUP_BANDS: readonly CrowdGroupBand[] = [
  { kind: "couple", weight: 0.14, minSize: 2, maxSize: 2 },
  { kind: "family", weight: 0.12, minSize: 3, maxSize: 5 },
  { kind: "friends", weight: 0.10, minSize: 2, maxSize: 4 },
];

function seededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => draw(state = (state + increment) >>> 0);
}

// Resume a path's stream after the occupancy draw. Empty paths never generate a walker's random values.
let draws = new Float64Array(1024);
function seededDraws(state: number, count: number): Float64Array {
  if (draws.length < count) draws = new Float64Array(2 ** Math.ceil(Math.log2(count)));
  for (let i = 0; i < count; i++) draws[i] = draw(state = (state + increment) >>> 0);
  return draws;
}

// The walker handed to `emit`: x, y, z, heading and stride.
const placedPose = new Float64Array(5);

function pose(x: number, y: number, z: number, heading: number, stride: number): Float64Array {
  placedPose[0] = x;
  placedPose[1] = y;
  placedPose[2] = z;
  placedPose[3] = heading;
  placedPose[4] = stride;
  return placedPose;
}

// The sampled point, its heading and the path's left normal, written into one reused array.
const sampled = new Float64Array(6);

// Each segment's length across the ground, worked out once per path: Math.hypot returns a fresh heap number.
const flatLengths = new WeakMap<WalkPolyline, Float64Array>();

function segmentFlatLengths(poly: WalkPolyline): Float64Array {
  let flat = flatLengths.get(poly);
  if (flat) return flat;
  const { points } = poly;
  flat = new Float64Array(Math.max(0, poly.cumLen.length - 1));
  for (let i = 0; i < flat.length; i++) {
    flat[i] = Math.hypot(points[(i + 1) * 3]! - points[i * 3]!, points[(i + 1) * 3 + 2]! - points[i * 3 + 2]!) || 1;
  }
  flatLengths.set(poly, flat);
  return flat;
}

function samplePolyline(poly: WalkPolyline, flat: Float64Array, distance: number, dir: number, lateral: number): Float64Array {
  const { points, cumLen } = poly;
  const count = cumLen.length;
  let lo = 0, hi = count - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >>> 1;
    if (cumLen[mid]! <= distance) lo = mid;
    else hi = mid - 1;
  }
  const d0 = cumLen[lo]!, d1 = cumLen[lo + 1]!;
  const segLen = Math.max(1e-6, d1 - d0);
  const t = Math.max(0, Math.min(1, (distance - d0) / segLen));
  const i0 = lo * 3, i1 = (lo + 1) * 3;
  const ax = points[i0]!, ay = points[i0 + 1]!, az = points[i0 + 2]!;
  const bx = points[i1]!, by = points[i1 + 1]!, bz = points[i1 + 2]!;
  const dx = bx - ax, dz = bz - az;
  const flatLen = flat[lo]!;
  const nx = -dz / flatLen, nz = dx / flatLen;
  sampled[0] = ax + dx * t + nx * lateral;
  sampled[1] = ay + (by - ay) * t;
  sampled[2] = az + dz * t + nz * lateral;
  sampled[3] = Math.atan2(dir * dz, dir * dx);
  sampled[4] = nx;
  sampled[5] = nz;
  return sampled;
}

// The open squares each path's bounds touch, in the index's order, so a walker asks only those for the square
// it crosses. Kept per index.
const squaresByPath = new WeakMap<CrowdWalkIndex, (readonly CrowdPlaceArea[])[]>();

function pathSquares(index: CrowdWalkIndex): (readonly CrowdPlaceArea[])[] {
  const known = squaresByPath.get(index);
  if (known) return known;
  const { districts } = index;
  // A district's paths cross only its own squares, and the rest of the city's only the rest's.
  const ownerOf = (p: number): number => districts ? (districts.parts.findIndex((part) => p >= part.first && p < part.end)) : -1;
  const lists = index.polylines.map((poly, p) => index.outdoorPlaces.filter((a, i) =>
    (!districts || districts.placeDistrict[i] === ownerOf(p))
    && a.x + a.halfW >= poly.minX && a.x - a.halfW <= poly.maxX && a.z + a.halfD >= poly.minZ && a.z - a.halfD <= poly.maxZ));
  squaresByPath.set(index, lists);
  return lists;
}

/**
 * Places visible unrecorded travelling crowd members and the resting crowd of an opened floor on demand
 * from the run seed and immutable crowd counts. Returns the number of emitted walkers.
 */
export function placeVisibleCrowd(input: VisibleCrowdInput): number {
  return finishSteps(visibleCrowdSteps(input));
}

export function* visibleCrowdSteps(input: VisibleCrowdInput, budgetMs = Infinity): WorkSteps<number> {
  const { index, bounds, view, crowd, recordedMoving, seed, renderTick, residentScale, openCutaway, wallBlocked, room, emit } = input;
  room?.begin(undefined, budgetMs);
  const maxTotal = input.maxTotal ?? DEFAULT_MAX_TOTAL;
  const maxPerPlace = input.maxPerPlace ?? DEFAULT_MAX_PER_PLACE;
  if (maxTotal <= 0) return 0;

  const [minX, maxX, minZ, maxZ] = bounds;
  const seedHash = hashString(seed || "noopolis");
  // With districts, the first `coreEnd` paths are the rest of the city's; each district's follow.
  const coreEnd = index.districts?.coreCount ?? index.polylines.length;
  const groups = index.groupCycle;
  const groupCount = groups.length;
  let placed = 0;

  const unrecorded = Math.max(0, crowd.travelling - recordedMoving);
  if (unrecorded > 0 && index.totalWeight > 0) {
    const bands = index.groupBands?.length ? index.groupBands : DEFAULT_GROUP_BANDS;
    const tourBands = bands.filter((b) => b.kind === "tour" && b.weight > 0);
    const smallBands = bands.filter((b) => b.kind !== "tour" && b.weight > 0);
    const baseSpeed = unitsPerCrowdStep(residentScale);

    let tourBudget = 0;
    const tours = room && new Map<WalkPolyline, CrowdTour>();
    if (tourBands.length && unrecorded >= 60) {
      const tourWeight = tourBands.reduce((acc, b) => acc + b.weight, 0);
      const tourSpec = tourBands[0]!;
      const desired = Math.round(unrecorded * tourWeight);
      const targetTourPeople = Math.min(unrecorded, maxTotal - placed, desired >= tourSpec.minSize ? desired : (unrecorded >= 120 ? tourSpec.minSize + 4 : 0));
      const longPolys = index.polylines.slice(0, coreEnd).filter((poly) => poly.length >= 16 * residentScale);
      if (targetTourPeople >= tourSpec.minSize && longPolys.length) {
        const rand = seededRng(mixSeed(seedHash, longPolys.length, 7));
        let remaining = targetTourPeople;
        let tourIdx = 0;
        while (remaining >= tourSpec.minSize && placed < maxTotal && tourIdx < 24) {
          const span = Math.max(1, tourSpec.maxSize - tourSpec.minSize + 1);
          const size = Math.min(remaining, maxTotal - placed, tourSpec.minSize + Math.floor(rand() * span));
          const poly = longPolys[Math.floor(rand() * longPolys.length)]!;
          const phase = rand();
          const dir = rand() < 0.5 ? 1 : -1;
          const speed = baseSpeed * 0.86;
          const lateral = (rand() - 0.5) * Math.min(0.35 * residentScale, poly.halfWidth * 0.6);
          const travel = renderTick * speed;
          if (tours) {
            // One walk carries one tour.
            const from = longPolys.indexOf(poly);
            for (let k = 0; k < longPolys.length; k++) {
              const walk = longPolys[(from + k) % longPolys.length]!;
              if (!tours.has(walk)) { tours.set(walk, { number: tourIdx, size, phase, dir }); break; }
            }
          }
          const inBounds = !tours && !(poly.maxX < minX || poly.minX > maxX || poly.maxZ < minZ || poly.minZ > maxZ)
            && !(view && outOfGroundView(view, poly.minX, poly.maxX, poly.minZ, poly.maxZ));
          if (inBounds) {
            for (let m = 0; m < size; m++) {
              const id = `crowd-tour.${tourIdx}.${m}`;
              const [along, side] = groupFormationOffset(m, size, true, id);
              const dist = ((phase * poly.length + dir * (travel + along * residentScale)) % poly.length + poly.length) % poly.length;
              const lat = Math.max(-poly.halfWidth, Math.min(poly.halfWidth, lateral + side * residentScale * dir));
              const at = samplePolyline(poly, segmentFlatLengths(poly), dist, dir, lat);
              const x = at[0]!, z = at[2]!, heading = at[3]!;
              if (x >= minX && x <= maxX && z >= minZ && z <= maxZ && (!view || inGroundView(view, x, z))) {
                emit(pose(x, room?.groundY(x, z) ?? at[1]!, z, heading, travel), "blue", id, true, size, m === 0, false);
                placed++;
              }
            }
          }
          remaining -= size;
          tourBudget += size;
          tourIdx++;
        }
      }
    }

    const regularUnrecorded = Math.max(0, unrecorded - tourBudget);
    // Walkers the simulation places on links go to those streets; only the rest spread over every path.
    const route = polylineLinkLoads(index, input.walkLinks);
    // The walkers the simulation puts on a district's links are that district's; the rest of the city draws from what is left,
    // by its own paths and its own weight, so a district added to the map takes nothing from the others and gives them nothing.
    let districtLoad = 0;
    for (let p = coreEnd; p < route.loads.length; p++) districtLoad += route.loads[p]!;
    const coreLoad = route.total - districtLoad;
    const budget = Math.max(0, regularUnrecorded - districtLoad);
    const onRoutes = Math.min(budget, coreLoad);
    const routeShare = coreLoad > 0 ? onRoutes / coreLoad : 0;
    const density = (budget - onRoutes) / index.totalWeight;
    if (room) {
      yield;
      const loads = spreadLoads(index, route.loads);
      if (input.eye) {
        const x = input.eye[0]!, z = input.eye[2]!;
        for (const poly of index.polylines) if (poly.minX < x + FIRST && poly.maxX > x - FIRST && poly.minZ < z + FIRST && poly.maxZ > z - FIRST) room.of(poly);
      }
      const lanes = { room, walks: input.walks, share: input.share, busy: busyAt(input.minute), others: othersAlong(input.others ?? []), bounds, view, seedHash, renderTick, baseSpeed, groups, bands: COMPANY, emit };
      for (let p = 0; p < index.polylines.length && placed < maxTotal; p++) {
        if (budgetMs !== Infinity && p % 256 === 0) yield;
        const poly = index.polylines[p]!;
        if (poly.maxX < minX - CROWD_REACH || poly.minX > maxX + CROWD_REACH || poly.maxZ < minZ - CROWD_REACH || poly.minZ > maxZ + CROWD_REACH) continue;
        if (view && outOfGroundView(view, poly.minX - CROWD_REACH, poly.maxX + CROWD_REACH, poly.minZ - CROWD_REACH, poly.maxZ + CROWD_REACH)) continue;
        const expected = density * poly.weight + (p < coreEnd ? routeShare : 1) * loads[p]!, tour = tours?.get(poly);
        if (expected > 0 || tour) {
          placed += placeLanes(lanes, poly, expected, tour, maxTotal - placed);
          if (budgetMs !== Infinity) yield;
        }
      }
    }
    const squares = pathSquares(index);
    for (let p = room ? index.polylines.length : 0; p < index.polylines.length && placed < maxTotal; p++) {
      const poly = index.polylines[p]!;
      if (poly.maxX < minX || poly.minX > maxX || poly.maxZ < minZ || poly.minZ > maxZ) continue;
      if (view && outOfGroundView(view, poly.minX, poly.maxX, poly.minZ, poly.maxZ)) continue;
      const expected = density * poly.weight + (p < coreEnd ? routeShare : 1) * route.loads[p]!;
      if (expected <= 0) continue;
      const whole = Math.floor(expected), first = (mixSeed(seedHash, poly.seed ?? poly.index, 1) + increment) >>> 0;
      const count = Math.min(whole + (draw(first) < expected - whole ? 1 : 0), maxTotal - placed);
      if (!count) continue;
      const stream = seededDraws(first, 7 * count);
      let next = 0;
      const len = poly.length;
      const flat = segmentFlatLengths(poly);
      const gap = Math.max(0.65, 0.75 * residentScale);
      for (let i = 0; i < count; ) {
        const phase = stream[next++]!;
        const dir = stream[next++]! < 0.5 ? 1 : -1;
        const speed = baseSpeed * (0.85 + stream[next++]! * 0.30);
        const group = groups[Math.floor(stream[next++]! * groupCount)] ?? "coral";
        let chosen: CrowdGroupBand | undefined;
        let roll = stream[next++]!;
        // Indexed loops here and below: an array's for-of iterator was a fresh object for every walker.
        for (let b = 0; b < smallBands.length; b++) {
          const band = smallBands[b]!;
          if (roll < band.weight) { chosen = band; break; }
          roll -= band.weight;
        }
        const span = chosen ? Math.max(1, chosen.maxSize - chosen.minSize + 1) : 1;
        const size = chosen ? chosen.minSize + Math.floor(stream[next++]! * span) : 1;
        const cluster = chosen && count - i >= 2 ? Math.min(3, count - i, size) : 1;
        // Stop together on broad pedestrian paths. Integrate moving time instead of
        // multiplying the clock by a changing speed, so a pause never skips distance.
        const broad = poly.halfWidth >= 1 && len >= 6;
        const jog = broad && cluster === 1 && phase < .12;
        const stroll = broad && phase >= .25;
        const cycle = renderTick + phase * 24;
        const lap = Math.floor(cycle / 24), part = cycle - lap * 24;
        const resting = stroll && part >= 16;
        const travel = stroll ? (lap * 16 + Math.min(16, part)) * speed * .74 : renderTick * speed * (jog ? 1.85 : 1);
        const body = Math.max(0.32, 0.42 * residentScale);
        // As many walk abreast as the path is wide; the rest follow behind.
        const perRow = Math.max(1, Math.min(cluster, Math.floor((poly.halfWidth * 2) / body) + 1));
        const abreast = (perRow - 1) * body, reach = poly.halfWidth;
        const center = (stream[next++]! - 0.5) * 2 * Math.max(0, reach * 0.92 - abreast / 2);
        for (let m = 0; m < cluster; m++) {
          const row = Math.floor(m / perRow), col = m % perRow;
          const rowSize = Math.min(perRow, cluster - row * perRow);
          const along = (col - (rowSize - 1) / 2) * 0.15 - row * (body / residentScale);
          const slot = Math.floor(phase * Math.max(1, len / gap)) + i;
          const dist = ((slot * gap + dir * (travel + along * residentScale)) % len + len) % len;
          const lat = Math.max(-reach, Math.min(reach, center + (col - (rowSize - 1) / 2) * body));
          const at = samplePolyline(poly, flat, dist, dir, 0);
          const cx = at[0]!, y = at[1]!, cz = at[2]!, heading = at[3]!;
          let area: CrowdPlaceArea | undefined;
          const near = squares[p]!;
          for (let q = 0; q < near.length; q++) {
            const a = near[q]!;
            if (Math.abs(cx - a.x) <= a.halfW && Math.abs(cz - a.z) <= a.halfD) { area = a; break; }
          }
          // The same point moved across the path, as sampling it again at this lateral offset gives.
          let x = cx + at[4]! * lat;
          let z = cz + at[5]! * lat;
          if (wallBlocked?.(x, z)) {
            const other = wallBlocked(cx - at[4]! * lat, cz - at[5]! * lat) ? 0 : -lat;
            x = cx + at[4]! * other;
            z = cz + at[5]! * other;
          }
          if (area) {
            const cols = Math.max(2, Math.floor((area.halfW * 2) / gap));
            const rows = Math.max(2, Math.floor((area.halfD * 2) / gap));
            const col = (slot + m) % cols;
            const row = (Math.floor(slot / cols) + Math.floor(travel / gap)) % rows;
            const sx = area.x - area.halfW + (col + 0.5) * ((area.halfW * 2) / cols);
            const sz = area.z - area.halfD + (row + 0.5) * ((area.halfD * 2) / rows);
            // The box round a square also holds the streets and houses beside it: whoever would stand there stays on the path.
            if ((!area.ring || pointInRing([sx, sz], area.ring)) && !area.obstructed?.(sx, sz) && !wallBlocked?.(sx, sz)) { x = sx; z = sz; }
          }
          if (x >= minX && x <= maxX && z >= minZ && z <= maxZ && (!view || inGroundView(view, x, z))) {
            const isChild = chosen?.kind === "family" && cluster >= 3 && m >= 2;
            const facing = resting ? heading + (cluster > 1 ? (col ? -1 : 1) : Math.sign(lat)) * Math.PI / 2 : heading;
            emit(pose(x, room?.groundY(x, z) ?? y, z, facing, resting ? 0 : travel), group, crowdId(poly.key ?? poly.index, i + m), !resting, cluster, false, isChild);
            placed++;
          }
        }
        i += cluster;
      }
    }
  }

  const placeArea = (area: CrowdPlaceArea): void => {
    if (placed >= maxTotal) return;
    const raw = crowd.at[area.id] ?? 0;
    if (raw <= 0) return;
    if (area.x + area.halfW < minX || area.x - area.halfW > maxX || area.z + area.halfD < minZ || area.z - area.halfD > maxZ) return;
    const count = Math.min(raw, maxPerPlace, maxTotal - placed);
    const rand = seededRng(mixSeed(seedHash, hashString(area.id), 2));
    for (let i = 0; i < count; i++) {
      const x = area.x + (rand() - 0.5) * 2 * area.halfW;
      const z = area.z + (rand() - 0.5) * 2 * area.halfD;
      const heading = rand() * Math.PI * 2;
      const group = groups[Math.floor(rand() * groupCount)] ?? "blue";
      if (x < minX || x > maxX || z < minZ || z > maxZ) continue;
      emit(pose(x, area.y, z, heading, 0), group, `crowd-at.${area.id}.${i}`, false);
      placed++;
    }
  };

  // People staying on open squares gather in groups (street-square-life.ts); only an opened floor is scattered here.
  if (openCutaway && !index.outdoorPlaces.some((a) => a.id === openCutaway.id)) placeArea(openCutaway);

  return placed;
}
