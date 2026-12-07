// Fast spatial obstacle checks and sidewalk offset scoring for real-city walking corridors.
// Pure layout geometry (no three.js, no DOM).
import type { CityMap, MapBox, MapRings, MapWay } from "./city-map-data.ts";
import { WAY_TUNNEL } from "./city-map-format.ts";
import { pointInRing, projectOnSegment } from "./city-map-plane.ts";
import {
  DECK_WIDTHS, DRIVABLE_WAYS, RAIL_BALLAST_HALF, SIDEWALK_WIDTH, TRAM_BED_HALF, wayHalfWidth,
} from "./city-map-way-width.ts";
import { ELEVATED_CANOPY_BASE } from "./city-stop-clearance.ts";
import type { Point2 } from "./street-path-types.ts";

export interface RoadHit {
  a: Point2;
  b: Point2;
  half: number;
  wayIndex: number;
  dist: number;
  foot: Point2;
}

interface SegmentEntry {
  a: Point2;
  b: Point2;
  half: number;
  wayIndex: number;
}

interface WaterBox {
  box: MapBox;
  rings: MapRings;
}

export interface ScoreableCorridor {
  way: MapWay;
  wayIndex: number;
  bridge: boolean;
  half: number;
  kerbs: readonly [boolean, boolean];
  points: Point2[];
}

const CELL = 8;
export const IDEAL_KERB_MARGIN = 0.42;
const KERB_FALLBACKS = [IDEAL_KERB_MARGIN, 0.28, 0.16, 0.08] as const;
const SERVICE_FALLBACKS = [0.26, 0.16, 0.08] as const;

const cellKey = (cx: number, cz: number): number => (cx + 32768) * 65536 + (cz + 32768);
export const dist2 = (a: Point2, b: Point2): number => Math.hypot(b[0] - a[0], b[1] - a[1]);
export const ptKey = ([x, z]: Point2): string =>
  Math.round(x * 1000).toString(36) + "." + Math.round(z * 1000).toString(36);

export function segNormal(a: Point2, b: Point2): Point2 {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
  return [-dz / len, dx / len];
}

function inRings(rings: MapRings, x: number, z: number): boolean {
  const outer = rings[0];
  if (!outer || outer.length < 3 || !pointInRing([x, z], outer)) return false;
  for (let i = 1; i < rings.length; i++) if (pointInRing([x, z], rings[i]!)) return false;
  return true;
}

function ringBox(ring: readonly Point2[]): MapBox {
  let l = Infinity, r = -Infinity, n = Infinity, f = -Infinity;
  for (const [x, z] of ring) {
    if (x < l) l = x; if (x > r) r = x;
    if (z < n) n = z; if (z > f) f = z;
  }
  return [l, r, n, f];
}

/** Spatial clearance lookup over simplified roads, rails, water and ground-level buildings. */
export class SidewalkObstacles {
  private readonly map: CityMap | undefined;
  private readonly roads = new Map<number, SegmentEntry[]>();
  private readonly rails = new Map<number, SegmentEntry[]>();
  private readonly waters: WaterBox[] = [];

  constructor(ways: readonly MapWay[], map?: CityMap) {
    this.map = map;
    const file = (grid: Map<number, SegmentEntry[]>, entry: SegmentEntry, pad: number): void => {
      const minX = Math.floor((Math.min(entry.a[0], entry.b[0]) - pad) / CELL);
      const maxX = Math.floor((Math.max(entry.a[0], entry.b[0]) + pad) / CELL);
      const minZ = Math.floor((Math.min(entry.a[1], entry.b[1]) - pad) / CELL);
      const maxZ = Math.floor((Math.max(entry.a[1], entry.b[1]) + pad) / CELL);
      for (let cx = minX; cx <= maxX; cx++) {
        for (let cz = minZ; cz <= maxZ; cz++) {
          const k = cellKey(cx, cz), list = grid.get(k);
          if (list) list.push(entry); else grid.set(k, [entry]);
        }
      }
    };
    for (let wi = 0; wi < ways.length; wi++) {
      const way = ways[wi]!;
      if ((way.flags & WAY_TUNNEL) || !DRIVABLE_WAYS.has(way.kind) || way.points.length < 2) continue;
      const half = wayHalfWidth(way);
      for (let i = 0; i + 1 < way.points.length; i++) {
        file(this.roads, { a: way.points[i]!, b: way.points[i + 1]!, half, wayIndex: wi }, half + 0.5);
      }
    }
    if (map) {
      for (const rail of map.rails) {
        if ((rail.flags & WAY_TUNNEL) || (rail.kind !== "tram" && rail.kind !== "rail") || rail.points.length < 2) continue;
        const half = rail.kind === "tram" ? TRAM_BED_HALF : RAIL_BALLAST_HALF;
        for (let i = 0; i + 1 < rail.points.length; i++) {
          file(this.rails, { a: rail.points[i]!, b: rail.points[i + 1]!, half, wayIndex: -1 }, half + 0.4);
        }
      }
      for (const rings of map.water) {
        if ((rings[0]?.length ?? 0) >= 3) this.waters.push({ box: ringBox(rings[0]!), rings });
      }
    }
  }

  inBuilding(x: number, z: number): boolean {
    if (!this.map) return false;
    for (const b of this.map.buildingsNear(x, z, 0.5)) {
      if (b.outline || b.hidden || b.base >= ELEVATED_CANOPY_BASE) continue;
      if ((b.rings[0]?.length ?? 0) >= 3 && inRings(b.rings, x, z)) return true;
    }
    return false;
  }

  inWater(x: number, z: number): boolean {
    for (const w of this.waters) {
      const [l, r, n, f] = w.box;
      if (x < l || x > r || z < n || z > f) continue;
      if (inRings(w.rings, x, z)) return true;
    }
    return false;
  }

  roadHit(x: number, z: number, excludeWayIndex = -1): RoadHit | undefined {
    const k = cellKey(Math.floor(x / CELL), Math.floor(z / CELL));
    let best: RoadHit | undefined;
    for (const seg of this.roads.get(k) ?? []) {
      if (seg.wayIndex === excludeWayIndex) continue;
      const hit = projectOnSegment([x, z], seg.a, seg.b);
      if (hit.distance < seg.half - 0.02 && (!best || hit.distance < best.dist)) {
        best = { ...seg, dist: hit.distance, foot: hit.at };
      }
    }
    return best;
  }

  inOtherRoad(x: number, z: number, excludeWayIndex: number): boolean {
    return this.roadHit(x, z, excludeWayIndex) !== undefined;
  }

  inRail(x: number, z: number): boolean {
    const k = cellKey(Math.floor(x / CELL), Math.floor(z / CELL));
    for (const seg of this.rails.get(k) ?? []) {
      if (projectOnSegment([x, z], seg.a, seg.b).distance < seg.half) return true;
    }
    return false;
  }
}

export function mitredPoints(points: readonly Point2[], signedOffset: number): Point2[] {
  const n = points.length;
  if (!signedOffset || n < 2) return points.map((p) => [p[0], p[1]]);
  const out: Point2[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const p = points[i]!;
    const nIn = i > 0 ? segNormal(points[i - 1]!, p) : undefined;
    const nOut = i + 1 < n ? segNormal(p, points[i + 1]!) : undefined;
    let mx = (nIn?.[0] ?? 0) + (nOut?.[0] ?? 0);
    let mz = (nIn?.[1] ?? 0) + (nOut?.[1] ?? 0);
    const ml = Math.hypot(mx, mz);
    const ref = nOut ?? nIn!;
    if (ml < 1e-4) {
      mx = ref[0]; mz = ref[1];
    } else {
      mx /= ml; mz /= ml;
    }
    const scale = 1 / Math.max(0.5, mx * ref[0] + mz * ref[1]);
    out[i] = [p[0] + mx * signedOffset * scale, p[1] + mz * signedOffset * scale];
  }
  return out;
}

export function bridgeOffset(way: MapWay, half: number): number {
  const deckHalf = DECK_WIDTHS[way.kind] / 2;
  return Math.min(deckHalf - 0.06, Math.max(half + 0.12, deckHalf - 0.12));
}

function collectSamples(corridor: ScoreableCorridor): { seg: number; t: number; nx: number; nz: number }[] {
  const { points, half } = corridor;
  const totalLen = points.reduce((acc, p, i) => (i ? acc + dist2(points[i - 1]!, p) : 0), 0);
  const endSkip = Math.min(totalLen * 0.25, half + SIDEWALK_WIDTH + 0.8);
  const samples: { seg: number; t: number; nx: number; nz: number }[] = [];
  let acc = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i]!, b = points[i + 1]!, segLen = dist2(a, b);
    if (segLen < 1e-4) continue;
    const [nx, nz] = segNormal(a, b);
    const steps = Math.max(1, Math.min(3, Math.ceil(segLen / 6)));
    for (let s = 0; s < steps; s++) {
      const f = (s + 0.5) / steps, along = acc + segLen * f;
      if (along >= endSkip && along <= totalLen - endSkip) samples.push({ seg: i, t: f, nx, nz });
    }
    acc += segLen;
  }
  if (!samples.length && points.length >= 2) {
    const mid = Math.floor((points.length - 1) / 2);
    const [nx, nz] = segNormal(points[mid]!, points[mid + 1]!);
    samples.push({ seg: mid, t: 0.5, nx, nz });
  }
  return samples;
}

/** Scores side +1 vs -1 across a chain of collinear drivable corridors and chooses per-corridor offsets. */
export function chooseChainSideAndOffsets(
  chain: readonly { corridor: ScoreableCorridor; sign: number }[],
  obstacles: SidewalkObstacles,
  pinTargets: ReadonlyMap<string, Point2[]>,
): { side: number; offset: number }[] {
  let sumNx = 0, sumNz = 0, doorBias = 0;
  const sampleSets = chain.map(({ corridor, sign }) => {
    const { points } = corridor;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!, b = points[i]!, len = dist2(a, b), [nx, nz] = segNormal(a, b);
      sumNx += nx * sign * len; sumNz += nz * sign * len;
    }
    for (let i = 0; i < points.length; i++) {
      const targets = pinTargets.get(ptKey(points[i]!));
      if (!targets) continue;
      const refA = i > 0 ? points[i - 1]! : points[i]!, refB = i + 1 < points.length ? points[i + 1]! : points[i]!;
      if (dist2(refA, refB) < 1e-4) continue;
      const [nx, nz] = segNormal(refA, refB);
      for (const t of targets) {
        const dot = (t[0] - points[i]![0]) * nx + (t[1] - points[i]![1]) * nz;
        if (Math.abs(dot) > 0.15) doorBias += Math.sign(dot) * sign;
      }
    }
    return collectSamples(corridor);
  });

  let bestChainSide = 1, bestChainScore = Infinity;
  let bestOffsets: number[] = chain.map(({ corridor }) => corridor.bridge ? bridgeOffset(corridor.way, corridor.half) : corridor.half + IDEAL_KERB_MARGIN);

  for (const chainSide of [1, -1] as const) {
    const worldPref = (chainSide * sumNz < -0.1 || (Math.abs(sumNz) <= 0.1 && chainSide * sumNx >= 0)) ? 0 : 0.25;
    const doorPenalty = doorBias !== 0 && Math.sign(doorBias) !== chainSide ? 1.2 : 0;
    let totalScore = worldPref + doorPenalty;
    const chosenOffsets: number[] = [];

    for (let c = 0; c < chain.length; c++) {
      const { corridor, sign } = chain[c]!, side = chainSide * sign;
      const hasKerb = side === 1 ? corridor.kerbs[0] : corridor.kerbs[1];
      const margins = corridor.bridge ? [bridgeOffset(corridor.way, corridor.half) - corridor.half] : hasKerb ? KERB_FALLBACKS : SERVICE_FALLBACKS;
      const kerbPenalty = !corridor.bridge && !hasKerb ? 3.0 : 0;
      const samples = sampleSets[c]!;
      let bestOff = corridor.half + margins[0]!, bestLocal = Infinity;

      for (let mIdx = 0; mIdx < margins.length; mIdx++) {
        const offset = corridor.half + margins[mIdx]!;
        let hits = 0;
        for (const s of samples) {
          const a = corridor.points[s.seg]!, b = corridor.points[s.seg + 1]!;
          const x = a[0] + (b[0] - a[0]) * s.t + s.nx * side * offset;
          const z = a[1] + (b[1] - a[1]) * s.t + s.nz * side * offset;
          if (obstacles.inBuilding(x, z)) hits += 6;
          if (obstacles.inWater(x, z)) hits += 8;
          if (obstacles.inRail(x, z)) hits += 5;
          if (obstacles.inOtherRoad(x, z, corridor.wayIndex)) hits += 4;
        }
        const score = (hits / Math.max(1, samples.length)) * 10 + kerbPenalty + mIdx * 0.6;
        if (score < bestLocal) { bestLocal = score; bestOff = offset; }
        if (hits === 0) break;
      }
      totalScore += bestLocal / chain.length;
      chosenOffsets.push(bestOff);
    }

    if (totalScore < bestChainScore) {
      bestChainScore = totalScore;
      bestChainSide = chainSide;
      bestOffsets = chosenOffsets;
    }
  }

  return chain.map(({ sign }, i) => ({ side: bestChainSide * sign, offset: bestOffsets[i]! }));
}

/** Nudges footway corridors that run parallel inside a drivable carriageway out past its kerb. */
export function nudgeParallelFootway(
  points: readonly Point2[],
  obstacles: SidewalkObstacles,
): { shifted: Point2[]; startV: Point2; endV: Point2 } {
  const out: Point2[] = points.map((p) => [p[0], p[1]]);
  const shiftPoint = (p: Point2, dirA: Point2, dirB: Point2): Point2 | undefined => {
    const hit = obstacles.roadHit(p[0], p[1]);
    if (!hit) return undefined;
    const fx = dirB[0] - dirA[0], fz = dirB[1] - dirA[1], fl = Math.hypot(fx, fz) || 1;
    const rx = hit.b[0] - hit.a[0], rz = hit.b[1] - hit.a[1], rl = Math.hypot(rx, rz) || 1;
    if (Math.abs((fx * rx + fz * rz) / (fl * rl)) < 0.65) return undefined;
    const dx = p[0] - hit.foot[0], dz = p[1] - hit.foot[1], d = Math.hypot(dx, dz);
    const [nx, nz] = d > 1e-3 ? [dx / d, dz / d] : segNormal(hit.a, hit.b);
    for (const margin of [0.22, 0.12, 0.05, 0.02]) {
      const target = hit.half + margin;
      const cx = hit.foot[0] + nx * target, cz = hit.foot[1] + nz * target;
      if (!obstacles.inBuilding(cx, cz) && !obstacles.inWater(cx, cz)) return [cx, cz];
    }
    return undefined;
  };

  for (let i = 0; i < points.length; i++) {
    const dirA = i > 0 ? points[i - 1]! : points[i]!;
    const dirB = i + 1 < points.length ? points[i + 1]! : points[i]!;
    const moved = shiftPoint(points[i]!, dirA, dirB);
    if (moved) out[i] = moved;
  }
  const startV: Point2 = [out[0]![0] - points[0]![0], out[0]![1] - points[0]![1]];
  const last = points.length - 1;
  const endV: Point2 = [out[last]![0] - points[last]![0], out[last]![1] - points[last]![1]];
  return { shifted: out, startV, endV };
}
