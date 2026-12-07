// Pure, view-only, deterministic crowd placement for drawing unrecorded Simfile cohort members
// inside the current camera frustum. Never imports simulation, runtime, ledger, DOM or three.js,
// so camera moves can never influence simulation outcomes or session digests.
import type { StreetEdge } from "../../../shared/layout/street-paths-graph.ts";
import type { GroupColorKey } from "../../../shared/layout/walker-markers.ts";
import { groupFormationOffset } from "./street-group-formation.ts";

export interface CrowdSnapshot {
  readonly at: Readonly<Record<string, number>>;
  readonly travelling: number;
  readonly groups?: number | undefined;
}

export interface CrowdGroupBand {
  readonly kind: "couple" | "family" | "friends" | "tour";
  readonly weight: number;
  readonly minSize: number;
  readonly maxSize: number;
  readonly guide?: boolean | undefined;
}

export interface WalkPolyline {
  readonly index: number;
  readonly points: Float32Array;
  readonly cumLen: Float32Array;
  readonly length: number;
  readonly halfWidth: number;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export interface CrowdPlaceArea {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly halfW: number;
  readonly halfD: number;
}

export interface CrowdWalkIndex {
  readonly polylines: readonly WalkPolyline[];
  readonly totalLength: number;
  readonly outdoorPlaces: readonly CrowdPlaceArea[];
  readonly groupCycle: readonly GroupColorKey[];
  readonly groupBands?: readonly CrowdGroupBand[] | undefined;
}

export interface VisibleCrowdInput {
  readonly index: CrowdWalkIndex;
  readonly bounds: readonly [minX: number, maxX: number, minZ: number, maxZ: number];
  readonly crowd: CrowdSnapshot;
  /** Cohort members already moving in `frame.agents`, subtracted from `crowd.travelling`. */
  readonly recordedMoving: number;
  readonly seed: string;
  readonly renderTick: number;
  readonly residentScale: number;
  /** Opened cutaway building area so resting indoor crowd appears on its open floor. */
  readonly openCutaway?: CrowdPlaceArea | undefined;
  readonly maxTotal?: number | undefined;
  readonly maxPerPlace?: number | undefined;
  readonly emit: (
    x: number,
    y: number,
    z: number,
    heading: number,
    stride: number,
    group: GroupColorKey,
    id: string,
    moving: boolean,
    groupSize?: number,
    guide?: boolean,
    child?: boolean,
  ) => void;
}

const DEFAULT_MAX_TOTAL = 5000;
const DEFAULT_MAX_PER_PLACE = 240;
const DEFAULT_GROUP_CYCLE: readonly GroupColorKey[] = ["coral", "coral", "gold", "green", "blue"];
const DEFAULT_GROUP_BANDS: readonly CrowdGroupBand[] = [
  { kind: "couple", weight: 0.14, minSize: 2, maxSize: 2 },
  { kind: "family", weight: 0.12, minSize: 3, maxSize: 5 },
  { kind: "friends", weight: 0.10, minSize: 2, maxSize: 4 },
];

function hashString(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

function mixSeed(a: number, b: number, c: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul((h ^ b) ^ (h >>> 13), 0xc2b2ae35);
  h = Math.imul((h ^ c) ^ (h >>> 16), 0x27d4eb2d);
  return (h ^ (h >>> 15)) >>> 0;
}

function seededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ptKey = (p: readonly [number, number, number]): string =>
  `${Math.round(p[0] * 100)},${Math.round(p[2] * 100)}`;

interface ChainEdge {
  aKey: string;
  bKey: string;
  a: readonly [number, number, number];
  b: readonly [number, number, number];
  len: number;
  halfWidth: number;
  used: boolean;
}

const SKIP_CROWD_SURFACES = new Set(["crossing", "entrance", "doorway"]);
function crowdHalfWidth(surface: string | undefined): number {
  if (surface === "pavement") return 0.85;
  if (surface === "park-path" || surface === "courtyard") return 0.55;
  if (surface === "bridge") return 0.05;
  if (surface === "sidewalk") return 0.16;
  return 0.14;
}

/**
 * Indexes a street walk graph into merged polylines and outdoor gathering areas for fast
 * frustum-culled crowd placement. Built lazily once per scene.
 */
export function buildCrowdWalkIndex(
  edges: readonly StreetEdge[],
  outdoorPlaces: readonly CrowdPlaceArea[],
  groupCycle: readonly GroupColorKey[] = DEFAULT_GROUP_CYCLE,
  groupBands?: readonly CrowdGroupBand[],
): CrowdWalkIndex {
  const seen = new Set<string>();
  const unique: ChainEdge[] = [];
  const adj = new Map<string, number[]>();

  for (const edge of edges) {
    if (edge.length < 1e-4 || edge.transfer || (edge.surface && SKIP_CROWD_SURFACES.has(edge.surface))) continue;
    const ak = ptKey(edge.from), bk = ptKey(edge.to);
    if (ak === bk) continue;
    const pair = ak < bk ? ak + "|" + bk : bk + "|" + ak;
    if (seen.has(pair)) continue;
    seen.add(pair);
    const idx = unique.length;
    unique.push({ aKey: ak, bKey: bk, a: edge.from, b: edge.to, len: edge.length, halfWidth: crowdHalfWidth(edge.surface), used: false });
    let listA = adj.get(ak);
    if (!listA) adj.set(ak, (listA = []));
    listA.push(idx);
    let listB = adj.get(bk);
    if (!listB) adj.set(bk, (listB = []));
    listB.push(idx);
  }

  const polylines: WalkPolyline[] = [];
  let totalLength = 0;

  const pushPolyline = (pts: (readonly [number, number, number])[], halfWidth: number): void => {
    if (pts.length < 2) return;
    const points = new Float32Array(pts.length * 3);
    const cumLen = new Float32Array(pts.length);
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, dist = 0;
    for (let i = 0; i < pts.length; i++) {
      const [x, y, z] = pts[i]!;
      points[i * 3] = x;
      points[i * 3 + 1] = y;
      points[i * 3 + 2] = z;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
      if (i > 0) {
        const [px, py, pz] = pts[i - 1]!;
        dist += Math.hypot(x - px, y - py, z - pz);
      }
      cumLen[i] = dist;
    }
    if (dist < 1e-4) return;
    polylines.push({ index: polylines.length, points, cumLen, length: dist, halfWidth, minX, maxX, minZ, maxZ });
    totalLength += dist;
  };

  const traceFrom = (startEdgeIdx: number, startAtA: boolean): void => {
    const first = unique[startEdgeIdx]!;
    first.used = true;
    const pts: (readonly [number, number, number])[] = startAtA ? [first.a, first.b] : [first.b, first.a];
    let curKey = startAtA ? first.bKey : first.aKey;
    while (true) {
      const nextList = adj.get(curKey);
      if (!nextList || nextList.length !== 2) break;
      const nextIdx = nextList.find((idx) => !unique[idx]!.used && unique[idx]!.halfWidth === first.halfWidth);
      if (nextIdx === undefined) break;
      const next = unique[nextIdx]!;
      next.used = true;
      if (next.aKey === curKey) {
        pts.push(next.b);
        curKey = next.bKey;
      } else {
        pts.push(next.a);
        curKey = next.aKey;
      }
    }
    pushPolyline(pts, first.halfWidth);
  };

  // Trace open chains from junctions (degree != 2) first, then remaining closed loops.
  for (let i = 0; i < unique.length; i++) {
    const edge = unique[i]!;
    if (edge.used) continue;
    const degA = adj.get(edge.aKey)?.length ?? 0;
    const degB = adj.get(edge.bKey)?.length ?? 0;
    if (degA !== 2) traceFrom(i, true);
    else if (degB !== 2) traceFrom(i, false);
  }
  for (let i = 0; i < unique.length; i++) {
    if (!unique[i]!.used) traceFrom(i, true);
  }

  return {
    polylines,
    totalLength,
    outdoorPlaces,
    groupCycle: groupCycle.length ? groupCycle : DEFAULT_GROUP_CYCLE,
    ...(groupBands?.length ? { groupBands } : {}),
  };
}

function samplePolyline(
  poly: WalkPolyline,
  distance: number,
  dir: number,
  lateral: number,
): [x: number, y: number, z: number, heading: number] {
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
  const flatLen = Math.hypot(dx, dz) || 1;
  const nx = -dz / flatLen, nz = dx / flatLen;
  const x = ax + dx * t + nx * lateral;
  const y = ay + (by - ay) * t;
  const z = az + dz * t + nz * lateral;
  const heading = Math.atan2(dir * dz, dir * dx);
  return [x, y, z, heading];
}

/**
 * Places visible unrecorded travelling crowd members and outdoor resting crowd members on demand
 * from the run seed and immutable crowd counts. Returns the number of emitted walkers.
 */
export function placeVisibleCrowd(input: VisibleCrowdInput): number {
  const { index, bounds, crowd, recordedMoving, seed, renderTick, residentScale, openCutaway, emit } = input;
  const maxTotal = input.maxTotal ?? DEFAULT_MAX_TOTAL;
  const maxPerPlace = input.maxPerPlace ?? DEFAULT_MAX_PER_PLACE;
  if (maxTotal <= 0) return 0;

  const [minX, maxX, minZ, maxZ] = bounds;
  const seedHash = hashString(seed || "noopolis");
  const groups = index.groupCycle;
  const groupCount = groups.length;
  let placed = 0;

  const unrecorded = Math.max(0, crowd.travelling - recordedMoving);
  if (unrecorded > 0 && index.totalLength > 0) {
    const bands = index.groupBands?.length ? index.groupBands : DEFAULT_GROUP_BANDS;
    const tourBands = bands.filter((b) => b.kind === "tour" && b.weight > 0);
    const smallBands = bands.filter((b) => b.kind !== "tour" && b.weight > 0);
    const baseSpeed = 1.15 * residentScale;
    const lateralRange = 0.85 * residentScale;

    let tourBudget = 0;
    if (tourBands.length && unrecorded >= 60) {
      const tourWeight = tourBands.reduce((acc, b) => acc + b.weight, 0);
      const tourSpec = tourBands[0]!;
      const desired = Math.round(unrecorded * tourWeight);
      const targetTourPeople = Math.min(unrecorded, maxTotal - placed, desired >= tourSpec.minSize ? desired : (unrecorded >= 120 ? tourSpec.minSize + 4 : 0));
      const longPolys = index.polylines.filter((poly) => poly.length >= 16 * residentScale);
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
          const inBounds = !(poly.maxX < minX || poly.minX > maxX || poly.maxZ < minZ || poly.minZ > maxZ);
          if (inBounds) {
            for (let m = 0; m < size; m++) {
              const id = `crowd-tour.${tourIdx}.${m}`;
              const [along, side] = groupFormationOffset(m, size, true, id);
              const dist = ((phase * poly.length + dir * (travel + along * residentScale)) % poly.length + poly.length) % poly.length;
              const lat = Math.max(-poly.halfWidth, Math.min(poly.halfWidth, lateral + side * residentScale * dir));
              const [x, y, z, heading] = samplePolyline(poly, dist, dir, lat);
              if (x >= minX && x <= maxX && z >= minZ && z <= maxZ) {
                emit(x, y, z, heading, travel, "blue", id, true, size, m === 0, false);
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
    const density = regularUnrecorded / index.totalLength;
    for (let p = 0; p < index.polylines.length && placed < maxTotal; p++) {
      const poly = index.polylines[p]!;
      if (poly.maxX < minX || poly.minX > maxX || poly.maxZ < minZ || poly.minZ > maxZ) continue;
      const expected = density * poly.length;
      const whole = Math.floor(expected);
      const frac = expected - whole;
      const rand = seededRng(mixSeed(seedHash, poly.index, 1));
      const count = Math.min(whole + (rand() < frac ? 1 : 0), maxTotal - placed);
      if (count <= 0) continue;
      const len = poly.length;
      for (let i = 0; i < count; ) {
        const phase = rand();
        const dir = rand() < 0.5 ? 1 : -1;
        const speed = baseSpeed * (0.85 + rand() * 0.30);
        const lateral = (rand() - 0.5) * Math.min(lateralRange, poly.halfWidth * 1.6);
        const group = groups[Math.floor(rand() * groupCount)] ?? "coral";
        let chosen: CrowdGroupBand | undefined;
        let roll = rand();
        for (const band of smallBands) {
          if (roll < band.weight) { chosen = band; break; }
          roll -= band.weight;
        }
        const span = chosen ? Math.max(1, chosen.maxSize - chosen.minSize + 1) : 1;
        const drawn = chosen ? chosen.minSize + Math.floor(rand() * span) : 1;
        const cluster = chosen && count - i >= 2 ? Math.min(count - i, drawn) : 1;
        const travel = renderTick * speed;
        for (let m = 0; m < cluster; m++) {
          const id = `crowd.${poly.index}.${i + m}`;
          const [along, side] = cluster > 1 ? groupFormationOffset(m, cluster, false, id) : [0, 0];
          const dist = ((phase * len + dir * (travel + along * residentScale)) % len + len) % len;
          const lat = Math.max(-poly.halfWidth, Math.min(poly.halfWidth, lateral + side * residentScale * dir));
          const [x, y, z, heading] = samplePolyline(poly, dist, dir, lat);
          if (x >= minX && x <= maxX && z >= minZ && z <= maxZ) {
            const isChild = chosen?.kind === "family" && cluster >= 3 && m >= 2;
            emit(x, y, z, heading, travel, group, id, true, cluster, false, isChild);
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
      emit(x, area.y, z, heading, 0, group, `crowd-at.${area.id}.${i}`, false);
      placed++;
    }
  };

  for (const area of index.outdoorPlaces) placeArea(area);
  if (openCutaway && !index.outdoorPlaces.some((a) => a.id === openCutaway.id)) placeArea(openCutaway);

  return placed;
}
