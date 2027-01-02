// Pure walk-graph polyline indexing and nearest-corridor lookup for deterministic crowd placement
// and group-formation containment. No simulation, runtime, ledger, DOM or three.js imports.
import { finishSteps, type WorkSteps } from "../../../core/index.ts";
import { pointInRing, type StreetEdge, type GroupColorKey } from "../../../shared/layout/index.ts";
import { insideRing } from "@noopolis/model";
import { SIDEWALK_WIDTH } from "./city-map-way-width.ts";
import type { Point2 } from "./street-path-types.ts";
import { districtKey } from "./street-crowd-keys.ts";

export interface CrowdSnapshot {
  readonly detail?: import("@noopolis/model").PopulationDay;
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
  /** A district's polyline: its random stream and walker ids come from this key (district id and geometry), never from its list position. */
  readonly key?: string | undefined;
  readonly seed?: number | undefined;
  readonly points: Float32Array;
  readonly cumLen: Float32Array;
  readonly length: number;
  readonly weight: number;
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
  // Mapped resting places on the square, clear of its doorway.
  readonly rest?: readonly (readonly [number, number, number])[];
  // A flight of steps in the square: people further along this ground direction stand higher, on the treads.
  readonly step?: { readonly x: number; readonly z: number; readonly height: number };
  // Authored treads inside this square. A share of the standing crowd uses these instead of the plaza knots.
  readonly benches?: readonly { x: number; y: number; z: number; heading: number }[];
  /** Seats people of the place may take; with a `shell` the seat stands in the house of a closed bowl (`BleacherSeat`). */
  readonly seats?: readonly { readonly x: number; readonly y: number; readonly z: number; readonly shell?: unknown }[];
  /** Solid objects, water and planting at a person's actual position, after leaving the group centre. */
  readonly obstructed?: (x: number, z: number) => boolean;
  /** How far round a spot everything is obstructed for certain, 0 where that is not known. Only where `obstructed` gives the
   *  same answer for good, because it knows no more than what stands on the map itself. */
  readonly walled?: (x: number, z: number) => number;
  // Walkable polygon of a square or courtyard.
  readonly ring?: readonly Point2[];
  /** How much higher than `y` the ground lies at a spot of a square on a slope. */
  readonly rise?: (x: number, z: number) => number;
  /** Where no group of a mapped square may gather: at a house. */
  readonly closed?: (x: number, z: number) => boolean;
}

/** Shared by walkers crossing a square and people gathering there. Its bounding box can include roads and houses. */
export function openSquarePoint(area: CrowdPlaceArea, x: number, z: number, blocked?: (x: number, z: number) => boolean): boolean {
  return (!area.ring || pointInRing([x, z], area.ring)) && !area.closed?.(x, z) && !area.obstructed?.(x, z) && !blocked?.(x, z);
}

export interface CrowdWalkIndex {
  readonly polylines: readonly WalkPolyline[];
  readonly totalWeight: number;
  readonly outdoorPlaces: readonly CrowdPlaceArea[];
  readonly groupCycle: readonly GroupColorKey[];
  readonly groupBands?: readonly CrowdGroupBand[] | undefined;
  /** The polyline each walk edge belongs to, by `walkPairKey` of its ends. */
  readonly edgePolylines?: ReadonlyMap<string, number> | undefined;
  /** Set when districts keep their own crowd: the first `coreCount` polylines are the rest of the city, then each district's in turn. */
  readonly districts?: CrowdDistrictParts | undefined;
}

/** A district that keeps its own crowd: a ring in scene units. */
export interface CrowdDistrict {
  readonly id: string;
  readonly ring: readonly (readonly [x: number, z: number])[];
}

export interface CrowdDistrictParts {
  readonly coreCount: number;
  /** Each district's polylines are `first` up to `end`; its weight is the sum of theirs. */
  readonly parts: readonly { readonly id: string; readonly first: number; readonly end: number; readonly weight: number }[];
  /** The district each outdoor place stands in, by its place index: -1 for the rest of the city. */
  readonly placeDistrict: readonly number[];
}

export interface CorridorBounds {
  readonly cx: number;
  readonly cz: number;
  readonly nx: number;
  readonly nz: number;
  readonly halfWidth: number;
  readonly along: readonly [min: number, max: number];
}

const DEFAULT_GROUP_CYCLE: readonly GroupColorKey[] = ["coral", "coral", "gold", "green", "blue"];
const SKIP_CROWD_SURFACES = new Set(["crossing"]);

const xzKey = (x: number, z: number): string => `${Math.round(x * 100)},${Math.round(z * 100)}`;
const ptKey = (p: readonly [number, number, number]): string => xzKey(p[0], p[2]);
const pairOf = (a: string, b: string): string => a < b ? a + "|" + b : b + "|" + a;

/** The key of the walk edge between two ground points, in either direction. */
export function walkPairKey(ax: number, az: number, bx: number, bz: number): string {
  return pairOf(xzKey(ax, az), xzKey(bx, bz));
}

interface ChainEdge {
  aKey: string;
  bKey: string;
  a: readonly [number, number, number];
  b: readonly [number, number, number];
  len: number;
  halfWidth: number;
  used: boolean;
}

/**
 * Lateral half-width (scene units) a walker's centre may stray from a walk edge on a given surface.
 * It must stay inside the drawn walkable strip: a sidewalk edge runs down the middle of a
 * SIDEWALK_WIDTH strip beside the kerb, so anything wider puts walkers on the carriageway.
 * Crowds read as wide on squares through outdoor-place placement, not by widening paths.
 */
export function crowdHalfWidth(surface: string | undefined): number {
  if (surface === "pavement") return 1.1;
  if (surface === "park-path" || surface === "courtyard") return 1.4;
  if (surface === "bridge") return 0.1;
  if (surface === "shared-street") return 0.4;
  if (surface === "sidewalk") return SIDEWALK_WIDTH / 2 - 0.16;
  return 0.2;
}

interface TracedGroup { polylines: WalkPolyline[]; totalWeight: number; pairs: Map<string, number> }

// Merges one group of walk edges into polylines numbered from `first`. A district's polylines are keyed by its id and their
// own geometry, so no other district's edges ever number or seed them.
function* traceGroupSteps(edges: readonly StreetEdge[], activity: readonly (readonly number[])[], first: number, district?: string): WorkSteps<TracedGroup> {
  const seen = new Set<string>();
  const unique: ChainEdge[] = [];
  const adj = new Map<string, number[]>();

  for (const [i, edge] of edges.entries()) {
    if (i && i % 256 === 0) yield;
    if (edge.length < 1e-4 || edge.transfer || (edge.surface && SKIP_CROWD_SURFACES.has(edge.surface))) continue;
    const ak = ptKey(edge.from), bk = ptKey(edge.to);
    if (ak === bk) continue;
    const pair = pairOf(ak, bk);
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
  let totalWeight = 0;
  // A 40-unit cell covers roughly one city block. Store the blocks around each station
  // or square once so the placement pass can still cull whole corridors each frame.
  const cellSize = 40;
  const busy = new Set<string>();
  for (const [x = 0, , z = 0] of activity) {
    const cx = Math.floor(x / cellSize), cz = Math.floor(z / cellSize);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) busy.add(`${cx + dx}/${cz + dz}`);
  }

  const pairs = new Map<string, number>();
  const keys = new Set<string>();
  const pushPolyline = (pts: (readonly [number, number, number])[], halfWidth: number, chain: readonly string[]): void => {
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
    const midX = Math.floor((minX + maxX) / (2 * cellSize)), midZ = Math.floor((minZ + maxZ) / (2 * cellSize));
    const nearDestination = busy.has(`${midX}/${midZ}`);
    const weight = dist * (nearDestination ? 2.8 : 1) * (activity.length && halfWidth >= 0.55 ? 1.4 : 1);
    for (const pair of chain) pairs.set(pair, first + polylines.length);
    const keyed = district === undefined ? undefined : districtKey(district, pts, keys);
    polylines.push({ index: first + polylines.length, ...(keyed && { key: keyed.key, seed: keyed.seed }), points, cumLen, length: dist, weight, halfWidth, minX, maxX, minZ, maxZ });
    totalWeight += weight;
  };

  const traceFrom = (startEdgeIdx: number, startAtA: boolean): void => {
    const start = unique[startEdgeIdx]!;
    start.used = true;
    const pts: (readonly [number, number, number])[] = startAtA ? [start.a, start.b] : [start.b, start.a];
    const chain = [pairOf(start.aKey, start.bKey)];
    let curKey = startAtA ? start.bKey : start.aKey;
    while (true) {
      const nextList = adj.get(curKey);
      if (!nextList || nextList.length !== 2) break;
      const nextIdx = nextList.find((idx) => !unique[idx]!.used && unique[idx]!.halfWidth === start.halfWidth);
      if (nextIdx === undefined) break;
      const next = unique[nextIdx]!;
      next.used = true;
      chain.push(pairOf(next.aKey, next.bKey));
      if (next.aKey === curKey) {
        pts.push(next.b);
        curKey = next.bKey;
      } else {
        pts.push(next.a);
        curKey = next.aKey;
      }
    }
    pushPolyline(pts, start.halfWidth, chain);
  };

  // Trace open chains from junctions (degree != 2) first, then remaining closed loops.
  for (let i = 0; i < unique.length; i++) {
    if (i && i % 256 === 0) yield;
    const edge = unique[i]!;
    if (edge.used) continue;
    const degA = adj.get(edge.aKey)?.length ?? 0;
    const degB = adj.get(edge.bKey)?.length ?? 0;
    if (degA !== 2) traceFrom(i, true);
    else if (degB !== 2) traceFrom(i, false);
  }
  for (let i = 0; i < unique.length; i++) {
    if (i && i % 256 === 0) yield;
    if (!unique[i]!.used) traceFrom(i, true);
  }
  return { polylines, totalWeight, pairs };
}

/**
 * Indexes a street walk graph into merged polylines and outdoor gathering areas for fast
 * frustum-culled crowd placement and group-formation containment. Built lazily once per scene.
 * With `districts`, each district's edges, busy squares and polylines are indexed apart from the rest of the city's
 * (the "core"), so nothing in one can number, weigh or seed another's.
 */
export function buildCrowdWalkIndex(
  edges: readonly StreetEdge[],
  outdoorPlaces: readonly CrowdPlaceArea[],
  groupCycle: readonly GroupColorKey[] = DEFAULT_GROUP_CYCLE,
  groupBands?: readonly CrowdGroupBand[],
  activity: readonly (readonly number[])[] = [],
  districts: readonly CrowdDistrict[] = [],
): CrowdWalkIndex {
  return finishSteps(crowdWalkIndexSteps(edges, outdoorPlaces, groupCycle, groupBands, activity, districts));
}

export function* crowdWalkIndexSteps(
  edges: readonly StreetEdge[],
  outdoorPlaces: readonly CrowdPlaceArea[],
  groupCycle: readonly GroupColorKey[] = DEFAULT_GROUP_CYCLE,
  groupBands?: readonly CrowdGroupBand[],
  activity: readonly (readonly number[])[] = [],
  districts: readonly CrowdDistrict[] = [],
): WorkSteps<CrowdWalkIndex> {
  const base = { outdoorPlaces, groupCycle: groupCycle.length ? groupCycle : DEFAULT_GROUP_CYCLE, ...(groupBands?.length ? { groupBands } : {}) };
  if (!districts.length) {
    const all = yield* traceGroupSteps(edges, activity, 0);
    return { polylines: all.polylines, totalWeight: all.totalWeight, ...base, edgePolylines: all.pairs };
  }
  // The district a ground point stands in (the first whose ring holds it), or -1 for the rest of the city.
  const within = (x: number, z: number): number => districts.findIndex((d) => insideRing([x, z], d.ring));
  const edgeGroups: StreetEdge[][] = [[], ...districts.map(() => [])];
  for (const edge of edges) edgeGroups[1 + within((edge.from[0] + edge.to[0]) / 2, (edge.from[2] + edge.to[2]) / 2)]!.push(edge);
  const activityGroups: (readonly number[])[][] = [[], ...districts.map(() => [])];
  for (const point of activity) activityGroups[1 + within(point[0] ?? 0, point[2] ?? 0)]!.push(point);
  const core = yield* traceGroupSteps(edgeGroups[0]!, activityGroups[0]!, 0);
  const polylines = [...core.polylines], pairs = new Map(core.pairs);
  const parts: { readonly id: string; readonly first: number; readonly end: number; readonly weight: number }[] = [];
  for (let i = 0; i < districts.length; i++) {
    const d = districts[i]!;
    const traced = yield* traceGroupSteps(edgeGroups[1 + i]!, activityGroups[1 + i]!, polylines.length, d.id);
    const first = polylines.length;
    polylines.push(...traced.polylines);
    for (const [pair, at] of traced.pairs) pairs.set(pair, at);
    parts.push({ id: d.id, first, end: polylines.length, weight: traced.totalWeight });
  }
  const placeDistrict = outdoorPlaces.map((a) => within(a.x, a.z));
  return { polylines, totalWeight: core.totalWeight, ...base, edgePolylines: pairs, districts: { coreCount: core.polylines.length, parts, placeDistrict } };
}

/** Finds the nearest walkable corridor segment around `(x, z)` so group formations stay inside its bounds. */
export function nearestWalkCorridor(
  index: CrowdWalkIndex,
  x: number,
  z: number,
  maxDist = 1.6,
): CorridorBounds | undefined {
  let bestD2 = maxDist * maxDist;
  let best: CorridorBounds | undefined;
  for (const poly of index.polylines) {
    if (x < poly.minX - maxDist || x > poly.maxX + maxDist || z < poly.minZ - maxDist || z > poly.maxZ + maxDist) continue;
    const pts = poly.points;
    const n = poly.cumLen.length;
    for (let i = 0; i + 1 < n; i++) {
      const i0 = i * 3, i1 = (i + 1) * 3;
      const ax = pts[i0]!, az = pts[i0 + 2]!;
      const bx = pts[i1]!, bz = pts[i1 + 2]!;
      const dx = bx - ax, dz = bz - az;
      const len2 = dx * dx + dz * dz;
      if (len2 < 1e-8) continue;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2));
      const cx = ax + dx * t, cz = az + dz * t;
      const ex = x - cx, ez = z - cz;
      const d2 = ex * ex + ez * ez;
      if (d2 < bestD2) {
        const len = Math.sqrt(len2);
        bestD2 = d2;
        best = { cx, cz, nx: -dz / len, nz: dx / len, halfWidth: poly.halfWidth, along: [-t * len, (1 - t) * len] };
      }
    }
  }
  return best;
}
