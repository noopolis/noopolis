// Centers OSM street centrelines inside clear P-LOD inter-building corridors during the Pompeii bake.
// Keeps shared intersections topologically connected and caps every lateral shift so registered OSM stays < 3 m.
import { CITY_UNIT } from "@noopolis/model";
import { pointInRing } from "../src/worlds/shared/layout/footprint-geometry.ts";
import type { BakedWay, P } from "./city-map-bake-pompeii-data.ts";
import type { RingEntry } from "./city-map-bake-pompeii-geo.ts";

const CELL_SIZE = 12;
const SCAN_STEP = 0.15 / CITY_UNIT;
const SCAN_RANGE = 6.5 / CITY_UNIT;
const MAX_SHIFT = 2.6 / CITY_UNIT;
const MIN_CORRIDOR = 1.0 / CITY_UNIT;
const WALL_TRIGGER = 0.55 / CITY_UNIT;
const SEG_SUBDIV_TRIGGER = 4.5 / CITY_UNIT;
const SEG_SUBDIV_MAX = 3.8 / CITY_UNIT;
const CENTER_SUBDIV_TRIGGER = 10 / CITY_UNIT;
const CENTER_SUBDIV_MAX = 7 / CITY_UNIT;
const MAX_CENTER_CORRIDOR = 12.5 / CITY_UNIT;
const CENTER_TRIGGER = 0.25 / CITY_UNIT;

interface CorridorInfo { s: number; twoSided: boolean; width: number }

export interface CorridorCenterSummary {
  adjustedWays: number;
  movedVertices: number;
  movedJunctions: number;
}

class RingGrid {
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

  near(x: number, z: number, pad: number): RingEntry[] {
    const cx0 = Math.floor((x - pad) / CELL_SIZE), cx1 = Math.floor((x + pad) / CELL_SIZE);
    const cz0 = Math.floor((z - pad) / CELL_SIZE), cz1 = Math.floor((z + pad) / CELL_SIZE);
    const seen = new Set<RingEntry>();
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cz = cz0; cz <= cz1; cz++) {
        for (const e of this.cells.get(`${cx},${cz}`) ?? []) {
          if (x >= e.box[0] - pad && x <= e.box[1] + pad && z >= e.box[2] - pad && z <= e.box[3] + pad) {
            seen.add(e);
          }
        }
      }
    }
    return [...seen];
  }

  inside(x: number, z: number, rings?: readonly RingEntry[]): boolean {
    const list = rings ?? this.near(x, z, 0.05);
    for (const e of list) {
      if (x >= e.box[0] && x <= e.box[1] && z >= e.box[2] && z <= e.box[3] && pointInRing([x, z], e.ring)) {
        return true;
      }
    }
    return false;
  }

  edgeDistance(x: number, z: number, rings: readonly RingEntry[]): number {
    let bestSq = Infinity;
    for (const e of rings) {
      const r = e.ring;
      for (let i = 0; i < r.length; i++) {
        const a = r[i]!, b = r[(i + 1) % r.length]!;
        const dx = b[0] - a[0], dz = b[1] - a[1];
        const l2 = dx * dx + dz * dz;
        const t = l2 > 1e-12 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2)) : 0;
        const ex = x - (a[0] + dx * t), ez = z - (a[1] + dz * t);
        const d2 = ex * ex + ez * ez;
        if (d2 < bestSq) bestSq = d2;
      }
    }
    return Math.sqrt(bestSq);
  }
}

const isStreetWay = (w: BakedWay): boolean =>
  (w.kind === "main" || w.kind === "street" || w.kind === "pedestrian") && w.name !== "Forum of Pompeii";

const vKey = (p: P): string => `${Math.round(p[0] * 100)},${Math.round(p[1] * 100)}`;

function segmentHitsBuilding(a: P, b: P, grid: RingGrid, pad = 0): boolean {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  if (len < 1e-4) return false;
  const steps = Math.max(2, Math.ceil(len / (1.5 / CITY_UNIT)));
  for (let k = 1; k < steps; k++) {
    const t = k / steps;
    const px = a[0] + dx * t, pz = a[1] + dz * t;
    const near = grid.near(px, pz, pad + 0.05);
    if (grid.inside(px, pz, near)) return true;
    if (pad > 0 && near.length > 0 && grid.edgeDistance(px, pz, near) < pad) return true;
  }
  return false;
}

function findCorridorInfo(p: P, nx: number, nz: number, grid: RingGrid, maxShift = MAX_SHIFT): CorridorInfo | null {
  const near = grid.near(p[0], p[1], SCAN_RANGE + 0.5);
  if (near.length === 0) return null;
  const steps = Math.round(SCAN_RANGE / SCAN_STEP);
  const intervals: [number, number][] = [];
  let openStart: number | null = null;
  for (let k = -steps; k <= steps; k++) {
    const s = k * SCAN_STEP;
    const clear = !grid.inside(p[0] + nx * s, p[1] + nz * s, near);
    if (clear) {
      if (openStart === null) openStart = s;
    } else if (openStart !== null) {
      intervals.push([openStart, (k - 1) * SCAN_STEP]);
      openStart = null;
    }
  }
  if (openStart !== null) intervals.push([openStart, steps * SCAN_STEP]);

  let best: CorridorInfo | null = null;
  let bestScore = Infinity;
  for (const [lo, hi] of intervals) {
    const width = hi - lo;
    if (width < MIN_CORRIDOR) continue;
    const openNeg = lo <= -SCAN_RANGE + SCAN_STEP * 1.5;
    const openPos = hi >= SCAN_RANGE - SCAN_STEP * 1.5;
    let sTarget: number;
    if (!openNeg && !openPos) {
      const mid = (lo + hi) / 2;
      if (Math.abs(mid) <= maxShift) {
        sTarget = mid;
      } else {
        const margin = Math.min(0.6 / CITY_UNIT, width * 0.4);
        sTarget = Math.max(lo + margin, Math.min(hi - margin, 0));
      }
    } else if (openNeg && !openPos) {
      sTarget = Math.min(0, hi - 1.1 / CITY_UNIT);
    } else if (!openNeg && openPos) {
      sTarget = Math.max(0, lo + 1.1 / CITY_UNIT);
    } else {
      sTarget = 0;
    }
    if (Math.abs(sTarget) > maxShift) continue;
    const qx = p[0] + nx * sTarget, qz = p[1] + nz * sTarget;
    if (grid.inside(qx, qz, near)) continue;
    const score = Math.abs(sTarget) - Math.min(width, 3 / CITY_UNIT) * 0.05;
    if (score < bestScore) {
      bestScore = score;
      best = { s: sTarget, twoSided: !openNeg && !openPos, width };
    }
  }
  return best;
}

const findCorridorShift = (p: P, nx: number, nz: number, grid: RingGrid, maxShift = MAX_SHIFT): number | null =>
  findCorridorInfo(p, nx, nz, grid, maxShift)?.s ?? null;

function findClearJunction(p: P, grid: RingGrid): P | null {
  const near = grid.near(p[0], p[1], MAX_SHIFT + 1.0);
  if (!grid.inside(p[0], p[1], near)) return null;
  const rStep = 0.25 / CITY_UNIT;
  const desiredClear = 0.45 / CITY_UNIT;
  let fallback: P | null = null;
  let fallbackClear = -1;
  for (let r = rStep; r <= MAX_SHIFT + 1e-6; r += rStep) {
    let bestAtR: P | null = null;
    let bestClear = -1;
    for (let k = 0; k < 16; k++) {
      const a = (k * Math.PI) / 8;
      const qx = p[0] + Math.cos(a) * r, qz = p[1] + Math.sin(a) * r;
      if (grid.inside(qx, qz, near)) continue;
      const clr = grid.edgeDistance(qx, qz, near);
      if (clr > bestClear) { bestClear = clr; bestAtR = [qx, qz]; }
    }
    if (bestAtR && bestClear >= desiredClear) return bestAtR;
    if (bestAtR && bestClear > fallbackClear) { fallbackClear = bestClear; fallback = bestAtR; }
  }
  return fallback;
}

function localNormal(pts: readonly P[], i: number): P | null {
  const prev = pts[Math.max(0, i - 1)]!;
  const next = pts[Math.min(pts.length - 1, i + 1)]!;
  const dx = next[0] - prev[0], dz = next[1] - prev[1], len = Math.hypot(dx, dz);
  return len > 1e-5 ? [-dz / len, dx / len] : null;
}

/**
 * Subdivides clashing OSM segments and shifts vertices perpendicularly into clear P-LOD corridors.
 * Mutates `ways[0..osmWayCount-1]` in place before street width measurement.
 */
export function centerWaysInCorridors(
  ways: BakedWay[],
  osmWayCount: number,
  buildingRings: readonly RingEntry[],
): CorridorCenterSummary {
  const grid = new RingGrid(buildingRings);
  // 1. Identify shared vertices across all OSM ways before subdividing.
  const vertexCounts = new Map<string, number>();
  for (let wi = 0; wi < osmWayCount; wi++) {
    for (const pt of ways[wi]!.points) {
      const k = vKey(pt);
      vertexCounts.set(k, (vertexCounts.get(k) ?? 0) + 1);
    }
  }
  const sharedKeys = new Set<string>();
  for (const [k, count] of vertexCounts) if (count >= 2) sharedKeys.add(k);

  // 2. Relocate any shared junction that sits inside a building, applying identically across all ways.
  const junctionMoves = new Map<string, P>();
  for (let wi = 0; wi < osmWayCount; wi++) {
    const w = ways[wi]!;
    if (!isStreetWay(w)) continue;
    for (const pt of w.points) {
      const k = vKey(pt);
      if (!sharedKeys.has(k) || junctionMoves.has(k)) continue;
      const moved = findClearJunction(pt, grid);
      if (moved) junctionMoves.set(k, moved);
    }
  }
  if (junctionMoves.size > 0) {
    for (let wi = 0; wi < osmWayCount; wi++) {
      const pts = ways[wi]!.points;
      for (let i = 0; i < pts.length; i++) {
        const moved = junctionMoves.get(vKey(pts[i]!));
        if (moved) pts[i] = [moved[0], moved[1]];
      }
    }
    for (const moved of junctionMoves.values()) sharedKeys.add(vKey(moved));
  }

  // 3. Subdivide segments that cross buildings or drift off-center inside long two-sided corridors.
  for (let wi = 0; wi < osmWayCount; wi++) {
    const w = ways[wi]!;
    if (!isStreetWay(w) || w.points.length < 2) continue;
    const nextPts: P[] = [w.points[0]!];
    for (let i = 1; i < w.points.length; i++) {
      const a = w.points[i - 1]!, b = w.points[i]!;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      let stepMax = 0;
      if (len > SEG_SUBDIV_TRIGGER && segmentHitsBuilding(a, b, grid, 0.25 / CITY_UNIT)) {
        stepMax = SEG_SUBDIV_MAX;
      } else if (len > CENTER_SUBDIV_TRIGGER) {
        const mid: P = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const info = findCorridorInfo(mid, -(b[1] - a[1]) / len, (b[0] - a[0]) / len, grid);
        if (info?.twoSided && info.width <= MAX_CENTER_CORRIDOR && Math.abs(info.s) >= 0.35 / CITY_UNIT) {
          stepMax = CENTER_SUBDIV_MAX;
        }
      }
      if (stepMax > 0) {
        const pieces = Math.ceil(len / stepMax);
        for (let s = 1; s < pieces; s++) {
          const t = s / pieces;
          nextPts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
        }
      }
      nextPts.push(b);
    }
    w.points = nextPts;
  }

  // 4. Shift non-junction vertices that clash with walls or drift off-center in two-sided corridors.
  let adjustedWays = 0;
  let movedVertices = 0;
  for (let wi = 0; wi < osmWayCount; wi++) {
    const w = ways[wi]!;
    if (!isStreetWay(w) || w.points.length < 2) continue;
    const orig = w.points.map((p): P => [p[0], p[1]]);
    const shifted = new Array<boolean>(orig.length).fill(false);
    let wayMoved = false;

    for (let i = 0; i < orig.length; i++) {
      const p = orig[i]!;
      if (sharedKeys.has(vKey(p))) continue;
      const n = localNormal(orig, i);
      if (!n) continue;
      const near = grid.near(p[0], p[1], WALL_TRIGGER + 0.1);
      const urgent = grid.inside(p[0], p[1], near)
        || (near.length > 0 && grid.edgeDistance(p[0], p[1], near) < WALL_TRIGGER)
        || (i > 0 && segmentHitsBuilding(orig[i - 1]!, p, grid))
        || (i + 1 < orig.length && segmentHitsBuilding(p, orig[i + 1]!, grid));
      const info = findCorridorInfo(p, n[0], n[1], grid);
      if (!info) continue;
      const offCenter = info.twoSided && info.width <= MAX_CENTER_CORRIDOR && Math.abs(info.s) >= CENTER_TRIGGER;
      if (!urgent && !offCenter) continue;
      if (Math.abs(info.s) > 0.02) {
        w.points[i] = [p[0] + n[0] * info.s, p[1] + n[1] * info.s];
        shifted[i] = true;
        movedVertices++;
        wayMoved = true;
      }
    }

    // 5. Rescue any remaining chord that still cuts across a protruding corner between two clear vertices.
    for (let pass = 0; pass < 2; pass++) {
      const updated: P[] = [w.points[0]!];
      let inserted = false;
      for (let i = 1; i < w.points.length; i++) {
        const a = w.points[i - 1]!, b = w.points[i]!;
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len > 1.0 / CITY_UNIT && segmentHitsBuilding(a, b, grid)) {
          const mid: P = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
          const nx = -(b[1] - a[1]) / len, nz = (b[0] - a[0]) / len;
          const s = findCorridorShift(mid, nx, nz, grid);
          if (s !== null) {
            updated.push([mid[0] + nx * s, mid[1] + nz * s]);
            movedVertices++;
            wayMoved = true;
            inserted = true;
          }
        }
        updated.push(b);
      }
      w.points = updated;
      if (!inserted) break;
    }

    // 6. Lightly smooth shifted chains (2 passes) only when smoothing keeps points and chords clear of walls.
    if (wayMoved && w.points.length === orig.length) {
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 1; i + 1 < w.points.length; i++) {
          if (!shifted[i]) continue;
          const prev = w.points[i - 1]!, curr = w.points[i]!, next = w.points[i + 1]!;
          const q: P = [0.25 * prev[0] + 0.5 * curr[0] + 0.25 * next[0], 0.25 * prev[1] + 0.5 * curr[1] + 0.25 * next[1]];
          if (Math.hypot(q[0] - orig[i]![0], q[1] - orig[i]![1]) > MAX_SHIFT) continue;
          const near = grid.near(q[0], q[1], 0.5 / CITY_UNIT);
          if (grid.inside(q[0], q[1], near)) continue;
          if (near.length > 0 && grid.edgeDistance(q[0], q[1], near) < 0.35 / CITY_UNIT) continue;
          if (!segmentHitsBuilding(prev, q, grid) && !segmentHitsBuilding(q, next, grid)) {
            w.points[i] = q;
          }
        }
      }
    }

    if (wayMoved) adjustedWays++;
  }

  return { adjustedWays, movedVertices, movedJunctions: junctionMoves.size };
}

/** Clips modern tourist footways/steps that cut through excavated buildings, preserving open exterior connectors. */
export function filterInteriorFootways(ways: BakedWay[], buildingRings: readonly RingEntry[]): { dropped: number; kept: number } {
  const grid = new RingGrid(buildingRings);
  const step = 0.5 / CITY_UNIT, minRun = 3.0 / CITY_UNIT, minLongRun = 8.0 / CITY_UNIT;
  const out: BakedWay[] = [];
  let dropped = 0, kept = 0;
  for (const w of ways) {
    if ((w.kind !== "footway" && w.kind !== "steps") || w.name) { out.push(w); continue; }
    let totalLen = 0, inLen = 0;
    const runs: P[][] = [];
    let cur: P[] = [];
    const flush = (): void => { if (cur.length >= 2) runs.push(cur); cur = []; };
    for (let i = 1; i < w.points.length; i++) {
      const a = w.points[i - 1]!, b = w.points[i]!, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 1e-4) continue;
      const n = Math.max(1, Math.ceil(len / step));
      for (let k = 0; k < n; k++) {
        const p0: P = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
        const p1: P = [a[0] + ((b[0] - a[0]) * (k + 1)) / n, a[1] + ((b[1] - a[1]) * (k + 1)) / n];
        const mid: P = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2];
        totalLen += len / n;
        if (grid.inside(mid[0], mid[1])) { inLen += len / n; flush(); }
        else { if (cur.length === 0) cur.push(p0); cur.push(p1); }
      }
    }
    flush();
    if (inLen === 0) { out.push(w); kept++; continue; }
    const mostlyInside = totalLen > 0 && inLen / totalLen >= 0.5;
    let added = false;
    for (const run of runs) {
      let rLen = 0;
      for (let i = 1; i < run.length; i++) rLen += Math.hypot(run[i]![0] - run[i - 1]![0], run[i]![1] - run[i - 1]![1]);
      if (rLen < (mostlyInside ? minLongRun : minRun)) continue;
      out.push({ ...w, points: [run[0]!, ...run.slice(1).filter((p, idx) => idx === run.length - 2 || idx % 2 === 1)] });
      kept++;
      added = true;
    }
    if (!added) dropped++;
  }
  ways.splice(0, ways.length, ...out);
  return { dropped, kept };
}
