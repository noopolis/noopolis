// Pure walk-graph polyline indexing and nearest-corridor lookup for deterministic crowd placement
// and group-formation containment. No simulation, runtime, ledger, DOM or three.js imports.
import { finishSteps, type WorkSteps } from "../../../core/index.ts";
import type { StreetEdge, GroupColorKey } from "../../../shared/layout/index.ts";
import { SIDEWALK_WIDTH } from "./city-map-way-width.ts";
import type { Point2 } from "./street-path-types.ts";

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
  readonly seats?: readonly { readonly x: number; readonly y: number; readonly z: number }[];
  // Optional walkable polygon for tilted ancient squares so spots cover the full plaza instead of an axis box.
  readonly ring?: readonly Point2[];
}

export interface CrowdWalkIndex {
  readonly polylines: readonly WalkPolyline[];
  readonly totalWeight: number;
  readonly outdoorPlaces: readonly CrowdPlaceArea[];
  readonly groupCycle: readonly GroupColorKey[];
  readonly groupBands?: readonly CrowdGroupBand[] | undefined;
  /** The polyline each walk edge belongs to, by `walkPairKey` of its ends. */
  readonly edgePolylines?: ReadonlyMap<string, number> | undefined;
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

/**
 * Indexes a street walk graph into merged polylines and outdoor gathering areas for fast
 * frustum-culled crowd placement and group-formation containment. Built lazily once per scene.
 */
export function buildCrowdWalkIndex(
  edges: readonly StreetEdge[],
  outdoorPlaces: readonly CrowdPlaceArea[],
  groupCycle: readonly GroupColorKey[] = DEFAULT_GROUP_CYCLE,
  groupBands?: readonly CrowdGroupBand[],
  activity: readonly (readonly number[])[] = [],
): CrowdWalkIndex {
  return finishSteps(crowdWalkIndexSteps(edges, outdoorPlaces, groupCycle, groupBands, activity));
}

export function* crowdWalkIndexSteps(
  edges: readonly StreetEdge[],
  outdoorPlaces: readonly CrowdPlaceArea[],
  groupCycle: readonly GroupColorKey[] = DEFAULT_GROUP_CYCLE,
  groupBands?: readonly CrowdGroupBand[],
  activity: readonly (readonly number[])[] = [],
): WorkSteps<CrowdWalkIndex> {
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

  const edgePolylines = new Map<string, number>();
  const pushPolyline = (pts: (readonly [number, number, number])[], halfWidth: number, pairs: readonly string[]): void => {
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
    for (const pair of pairs) edgePolylines.set(pair, polylines.length);
    polylines.push({ index: polylines.length, points, cumLen, length: dist, weight, halfWidth, minX, maxX, minZ, maxZ });
    totalWeight += weight;
  };

  const traceFrom = (startEdgeIdx: number, startAtA: boolean): void => {
    const first = unique[startEdgeIdx]!;
    first.used = true;
    const pts: (readonly [number, number, number])[] = startAtA ? [first.a, first.b] : [first.b, first.a];
    const pairs = [pairOf(first.aKey, first.bKey)];
    let curKey = startAtA ? first.bKey : first.aKey;
    while (true) {
      const nextList = adj.get(curKey);
      if (!nextList || nextList.length !== 2) break;
      const nextIdx = nextList.find((idx) => !unique[idx]!.used && unique[idx]!.halfWidth === first.halfWidth);
      if (nextIdx === undefined) break;
      const next = unique[nextIdx]!;
      next.used = true;
      pairs.push(pairOf(next.aKey, next.bKey));
      if (next.aKey === curKey) {
        pts.push(next.b);
        curKey = next.bKey;
      } else {
        pts.push(next.a);
        curKey = next.aKey;
      }
    }
    pushPolyline(pts, first.halfWidth, pairs);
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

  return {
    polylines,
    totalWeight,
    outdoorPlaces,
    groupCycle: groupCycle.length ? groupCycle : DEFAULT_GROUP_CYCLE,
    ...(groupBands?.length ? { groupBands } : {}),
    edgePolylines,
  };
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
