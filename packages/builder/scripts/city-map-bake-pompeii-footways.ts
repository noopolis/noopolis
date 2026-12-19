// Topology-preserving interior footway clipping, dead-end wall-stub pruning, and infill street filtering
// for the Pompeii AD 79 map bake.
import { CITY_UNIT } from "@noopolis/model";
import { WAY_PASSAGE } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { pointInRing } from "../src/worlds/shared/layout/footprint-geometry.ts";
import type { BakedWay, P } from "./city-map-bake-pompeii-data.ts";
import type { RingEntry } from "./city-map-bake-pompeii-geo.ts";

const CELL_SIZE = 12;
const WALK_KINDS = new Set(["main", "street", "pedestrian", "footway", "steps"]);
const ANCHOR_KINDS = new Set(["main", "street", "pedestrian"]);

// Matches encodeRun 0.1-unit coordinate quantization so graph checks mirror baked map.json exactly.
const qKey = (p: P): string => `${Math.round(p[0] * 10)},${Math.round(p[1] * 10)}`;

class BlockerGrid {
  private readonly cells = new Map<string, RingEntry[]>();

  constructor(rings: readonly RingEntry[]) {
    for (const entry of rings) {
      const [x0, x1, z0, z1] = entry.box;
      for (let cx = Math.floor(x0 / CELL_SIZE); cx <= Math.floor(x1 / CELL_SIZE); cx++) {
        for (let cz = Math.floor(z0 / CELL_SIZE); cz <= Math.floor(z1 / CELL_SIZE); cz++) {
          const key = `${cx},${cz}`;
          const bucket = this.cells.get(key);
          if (bucket) bucket.push(entry); else this.cells.set(key, [entry]);
        }
      }
    }
  }

  inside(x: number, z: number): boolean {
    const cx = Math.floor(x / CELL_SIZE), cz = Math.floor(z / CELL_SIZE);
    for (const e of this.cells.get(`${cx},${cz}`) ?? []) {
      if (x >= e.box[0] && x <= e.box[1] && z >= e.box[2] && z <= e.box[3] && pointInRing([x, z], e.ring)) {
        return true;
      }
    }
    return false;
  }

  segmentHits(a: P, b: P, stepM = 0.6): boolean {
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    if (len < 1e-4) return this.inside(a[0], a[1]);
    const steps = Math.max(2, Math.ceil((len * CITY_UNIT) / stepM));
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      if (this.inside(a[0] + dx * t, a[1] + dz * t)) return true;
    }
    return false;
  }
}

export interface FootwayFilterResult {
  dropped: number;
  kept: number;
  clippedKeys: Set<string>;
}

/**
 * Clips modern unnamed tourist footways/steps that cut through closed buildings while preserving all
 * ancient streets, street-to-street connectors, exact shared junction vertices, and non-interior paths.
 */
export function filterInteriorFootways(
  ways: BakedWay[],
  buildingRings: readonly RingEntry[],
): FootwayFilterResult {
  const grid = new BlockerGrid(buildingRings);
  const step = 0.45 / CITY_UNIT;

  // Record every vertex shared by >= 2 walkable ways or belonging to an anchor street/named way.
  const vertexWays = new Map<string, Set<number>>();
  const anchorKeys = new Set<string>();
  ways.forEach((w, wi) => {
    if (!WALK_KINDS.has(w.kind)) return;
    const isAnchor = ANCHOR_KINDS.has(w.kind) || Boolean(w.name);
    for (const p of w.points) {
      const k = qKey(p);
      if (isAnchor) anchorKeys.add(k);
      let set = vertexWays.get(k);
      if (!set) vertexWays.set(k, (set = new Set()));
      set.add(wi);
    }
  });
  const sharedKeys = new Set<string>(anchorKeys);
  for (const [k, set] of vertexWays) if (set.size >= 2) sharedKeys.add(k);

  const out: BakedWay[] = [];
  const clippedKeys = new Set<string>();
  let dropped = 0, kept = 0;

  for (const w of ways) {
    if ((w.kind !== "footway" && w.kind !== "steps") || w.name) {
      out.push(w);
      continue;
    }
    // Check if the entire way stays outside closed buildings.
    let totalLen = 0, inLen = 0;
    const runs: { pts: P[]; cutStart: boolean; cutEnd: boolean }[] = [];
    let cur: P[] = [];
    let curCutStart = false;
    const flush = (cutEnd: boolean): void => {
      if (cur.length >= 2) runs.push({ pts: cur, cutStart: curCutStart, cutEnd });
      cur = [];
      curCutStart = false;
    };

    for (let i = 1; i < w.points.length; i++) {
      const a = w.points[i - 1]!, b = w.points[i]!;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 1e-4) continue;
      totalLen += len;
      if (!grid.segmentHits(a, b, 0.45)) {
        // Segment stays completely outside closed buildings: preserve exact original endpoints.
        if (cur.length === 0) { cur.push(a); curCutStart = i > 1 && grid.inside(a[0], a[1]); }
        cur.push(b);
        continue;
      }
      const n = Math.max(1, Math.ceil(len / step));
      let segIn = 0;
      for (let k = 0; k < n; k++) {
        const p0: P = k === 0 ? a : [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
        const p1: P = k === n - 1 ? b : [a[0] + ((b[0] - a[0]) * (k + 1)) / n, a[1] + ((b[1] - a[1]) * (k + 1)) / n];
        const mid: P = [(p0[0] + p1[0]) * 0.5, (p0[1] + p1[1]) * 0.5];
        if (grid.inside(mid[0], mid[1])) {
          segIn += len / n;
          flush(true);
        } else {
          if (cur.length === 0) { cur.push(p0); curCutStart = k > 0 || i > 1; }
          cur.push(p1);
        }
      }
      inLen += segIn;
    }
    flush(false);

    if (inLen === 0) { out.push(w); kept++; continue; }

    // Never sever a short street-to-street link that only grazes a building corner.
    const startAnchor = anchorKeys.has(qKey(w.points[0]!));
    const endAnchor = anchorKeys.has(qKey(w.points.at(-1)!));
    if (startAnchor && endAnchor && totalLen <= 12 / CITY_UNIT && inLen / totalLen < 0.65) {
      out.push(w);
      kept++;
      continue;
    }

    let added = false;
    for (const run of runs) {
      let lo = 0, hi = run.pts.length - 1;
      if (run.cutStart) {
        while (lo <= hi && !sharedKeys.has(qKey(run.pts[lo]!))) lo++;
      }
      if (run.cutEnd) {
        while (hi >= lo && !sharedKeys.has(qKey(run.pts[hi]!))) hi--;
      }
      if (hi <= lo) continue;
      // Simplify intermediate non-junction points on clipped runs while keeping exact junctions & endpoints.
      const slice = run.pts.slice(lo, hi + 1);
      const compact: P[] = [slice[0]!];
      for (let i = 1; i + 1 < slice.length; i++) {
        const pt = slice[i]!;
        if (sharedKeys.has(qKey(pt))) { compact.push(pt); continue; }
        const prev = compact.at(-1)!, next = slice[i + 1]!;
        const dx = next[0] - prev[0], dz = next[1] - prev[1], l = Math.hypot(dx, dz);
        const cross = l > 1e-6 ? Math.abs((pt[0] - prev[0]) * dz - (pt[1] - prev[1]) * dx) / l : 0;
        if (cross > 0.04) compact.push(pt);
      }
      compact.push(slice.at(-1)!);
      if (run.cutStart) clippedKeys.add(qKey(compact[0]!));
      if (run.cutEnd) clippedKeys.add(qKey(compact.at(-1)!));
      out.push({ ...w, points: compact });
      kept++;
      added = true;
    }
    if (!added) dropped++;
  }

  ways.splice(0, ways.length, ...out);
  return { dropped, kept, clippedKeys };
}

/**
 * Prunes dangling dead-end stubs created by building clipping and removes isolated unnamed footway/steps
 * islands that do not connect to any ancient street, main artery, pedestrian way, or named path.
 */
export function pruneOrphanedFootways(ways: BakedWay[], clippedKeys: ReadonlySet<string>): { prunedStubs: number; prunedIslands: number } {
  let prunedStubs = 0;
  // 1. Iteratively trim unnamed footways/steps that now dead-end at a clipped junction.
  for (let pass = 0; pass < 8; pass++) {
    const deg = new Map<string, number>();
    for (const w of ways) {
      if (!WALK_KINDS.has(w.kind)) continue;
      for (let i = 1; i < w.points.length; i++) {
        const ka = qKey(w.points[i - 1]!), kb = qKey(w.points[i]!);
        if (ka === kb) continue;
        deg.set(ka, (deg.get(ka) ?? 0) + 1);
        deg.set(kb, (deg.get(kb) ?? 0) + 1);
      }
    }
    let changed = false;
    for (let wi = ways.length - 1; wi >= 0; wi--) {
      const w = ways[wi]!;
      if ((w.kind !== "footway" && w.kind !== "steps") || w.name || (w.flags & WAY_PASSAGE) !== 0) continue;
      if (w.points.length < 2) { ways.splice(wi, 1); prunedStubs++; changed = true; continue; }
      const k0 = qKey(w.points[0]!), k1 = qKey(w.points.at(-1)!);
      const dead0 = (deg.get(k0) ?? 0) <= 1 && clippedKeys.has(k0);
      const dead1 = (deg.get(k1) ?? 0) <= 1 && clippedKeys.has(k1);
      if (dead0 || dead1) {
        // Trim back along the way to the next branching vertex (deg >= 3) or drop the stub.
        let lo = 0, hi = w.points.length - 1;
        if (dead0) while (lo < hi && (deg.get(qKey(w.points[lo]!)) ?? 0) <= 2) lo++;
        if (dead1) while (hi > lo && (deg.get(qKey(w.points[hi]!)) ?? 0) <= 2) hi--;
        if (hi <= lo) { ways.splice(wi, 1); prunedStubs++; }
        else { w.points = w.points.slice(lo, hi + 1); }
        changed = true;
      }
    }
    if (!changed) break;
  }

  // 2. Drop unnamed footway/steps components disconnected from all anchor ways (main/street/pedestrian/named).
  const adj = new Map<string, Set<string>>();
  const anchorNodes = new Set<string>();
  const link = (a: string, b: string): void => {
    if (a === b) return;
    let sa = adj.get(a); if (!sa) adj.set(a, (sa = new Set())); sa.add(b);
    let sb = adj.get(b); if (!sb) adj.set(b, (sb = new Set())); sb.add(a);
  };
  for (const w of ways) {
    if (!WALK_KINDS.has(w.kind)) continue;
    const isAnchor = ANCHOR_KINDS.has(w.kind) || Boolean(w.name);
    for (let i = 0; i < w.points.length; i++) {
      const k = qKey(w.points[i]!);
      if (isAnchor) anchorNodes.add(k);
      if (i > 0) link(qKey(w.points[i - 1]!), k);
    }
  }
  const reachable = new Set<string>(anchorNodes);
  const queue = [...anchorNodes];
  while (queue.length) {
    const cur = queue.pop()!;
    for (const nb of adj.get(cur) ?? []) {
      if (!reachable.has(nb)) { reachable.add(nb); queue.push(nb); }
    }
  }
  let prunedIslands = 0;
  for (let wi = ways.length - 1; wi >= 0; wi--) {
    const w = ways[wi]!;
    if ((w.kind !== "footway" && w.kind !== "steps") || w.name) continue;
    if (!w.points.some((p) => reachable.has(qKey(p)))) {
      ways.splice(wi, 1);
      prunedIslands++;
    }
  }
  return { prunedStubs, prunedIslands };
}

/** Drops synthetic unexcavated infill street segments that cut across existing surveyed P-LOD parcels or monuments. */
export function filterInfillWays(ways: readonly BakedWay[], blockers: readonly RingEntry[]): BakedWay[] {
  const grid = new BlockerGrid(blockers);
  return ways.filter((w) => {
    for (let i = 1; i < w.points.length; i++) {
      if (grid.segmentHits(w.points[i - 1]!, w.points[i]!, 0.8)) return false;
    }
    return true;
  });
}
