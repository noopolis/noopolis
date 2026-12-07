// Per-way endpoint width tapers (collinear lane/width merges), oblique butt-end setbacks,
// and variable-width carriageway ribbon edges. Pure geometry.
import { finishSteps, type WorkSteps } from "../../../contract/steps.ts";
import type { Point2 } from "../../../shared/layout/street-paths-graph.ts";
import type { MapWay } from "../layout/city-map-data.ts";
import { wayProfile } from "./city-detail-streets.ts";
import { drawnPoints, isCarriageway } from "../layout/city-way-drawn.ts";

export interface EndAdjustment {
  targetHalf?: number;
  taperLen?: number;
  setback?: number;
}

export interface WayAdjustment {
  start?: EndAdjustment;
  end?: EndAdjustment;
}


const adjCache = new WeakMap<readonly MapWay[], Map<MapWay, WayAdjustment>>();

interface NodeArm {
  readonly way: MapWay;
  readonly end: -1 | 0 | 1;
  readonly heading: Point2;
  readonly half: number;
  readonly segLen: number;
  readonly wayLen: number;
}

function polylineLength(pts: readonly Point2[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
  return len;
}

const nodeKey = (x: number, z: number): number => (Math.round(x * 10) + 131072) * 262144 + (Math.round(z * 10) + 131072);

/** Computes per-way endpoint width tapers (collinear merges) and oblique butt-end setbacks. */
export function wayAdjustmentsOf(ways: readonly MapWay[], mergeTaperRatio = 4.5): Map<MapWay, WayAdjustment> {
  return finishSteps(wayAdjustmentsInSteps(ways, mergeTaperRatio));
}

/** Cooperative stepped version of `wayAdjustmentsOf` so tile-index preparation never causes a long task. */
export function* wayAdjustmentsInSteps(ways: readonly MapWay[], mergeTaperRatio = 4.5): WorkSteps<Map<MapWay, WayAdjustment>> {
  const cached = adjCache.get(ways);
  if (cached) return cached;
  const nodes = new Map<number, { ways: Set<MapWay>; arms: NodeArm[] }>();
  for (let wi = 0; wi < ways.length; wi++) {
    if (wi % 400 === 399) yield;
    const way = ways[wi]!;
    if (!isCarriageway(way)) continue;
    const half = wayProfile(way).half;
    const pts = drawnPoints(ways, way);
    const wayLen = polylineLength(pts);
    for (let i = 0; i < pts.length; i++) {
      const at = pts[i]!;
      const key = nodeKey(at[0], at[1]);
      let node = nodes.get(key);
      if (!node) nodes.set(key, (node = { ways: new Set(), arms: [] }));
      node.ways.add(way);
      const end: -1 | 0 | 1 = i === 0 ? 0 : i === pts.length - 1 ? 1 : -1;
      for (const to of [pts[i + 1], pts[i - 1]]) {
        if (!to) continue;
        const dx = to[0] - at[0], dz = to[1] - at[1], segLen = Math.hypot(dx, dz);
        if (segLen < 1e-4) continue;
        node.arms.push({ way, end, heading: [dx / segLen, dz / segLen], half, segLen, wayLen });
      }
    }
  }
  yield;

  const out = new Map<MapWay, WayAdjustment>();
  const ensure = (way: MapWay, end: 0 | 1): EndAdjustment => {
    let entry = out.get(way);
    if (!entry) out.set(way, (entry = {}));
    if (end === 0) return (entry.start ??= {});
    return (entry.end ??= {});
  };

  let ni = 0;
  for (const node of nodes.values()) {
    if (++ni % 800 === 0) yield;
    if (node.ways.size < 2 || node.arms.length < 2) continue;
    const { arms } = node;

    // 1. Collinear width merges: taper the wider arm smoothly down to the narrower arm's kerb.
    if (arms.length === 2) {
      const [a, b] = [arms[0]!, arms[1]!];
      const dot = a.heading[0] * b.heading[0] + a.heading[1] * b.heading[1];
      const diff = Math.abs(a.half - b.half);
      if (dot < -0.82 && diff > 0.08) {
        const wide = a.half > b.half ? a : b;
        const narrow = a.half > b.half ? b : a;
        if (wide.end !== -1 && wide.wayLen >= 1.2) {
          const adj = ensure(wide.way, wide.end);
          const taperLen = Math.min(wide.wayLen * 0.55, Math.max(1.5, Math.min(12, diff * mergeTaperRatio)));
          if (adj.targetHalf === undefined || narrow.half < adj.targetHalf) {
            adj.targetHalf = narrow.half;
            adj.taperLen = taperLen;
          }
        }
      }
      continue;
    }

    // 2. Multi-arm junctions: detect collinear through-pair for width tapers and oblique butt-end trimming. Of two
    // pairs nearly as straight, the street carries on in the one whose widths match best.
    let best = Infinity;
    let thruA: NodeArm | undefined;
    let thruB: NodeArm | undefined;
    for (let i = 0; i < arms.length; i++) {
      for (let j = i + 1; j < arms.length; j++) {
        const a = arms[i]!, b = arms[j]!;
        const dot = a.heading[0] * b.heading[0] + a.heading[1] * b.heading[1];
        if (dot >= -0.90) continue;
        const score = dot + (0.1 * Math.abs(a.half - b.half)) / Math.max(a.half, b.half);
        if (score < best) {
          best = score;
          thruA = a;
          thruB = b;
        }
      }
    }
    if (!thruA || !thruB) continue;

    // Taper collinear width step across a T/4-way junction if one side narrows.
    const thruDiff = Math.abs(thruA.half - thruB.half);
    if (thruDiff > 0.14) {
      const wide = thruA.half > thruB.half ? thruA : thruB;
      const narrow = thruA.half > thruB.half ? thruB : thruA;
      if (wide.end !== -1 && wide.wayLen >= 1.5) {
        const adj = ensure(wide.way, wide.end);
        const taperLen = Math.min(wide.wayLen * 0.5, Math.max(1.5, Math.min(10, thruDiff * mergeTaperRatio)));
        if (adj.targetHalf === undefined || narrow.half < adj.targetHalf) {
          adj.targetHalf = narrow.half;
          adj.taperLen = taperLen;
        }
      }
    }

    // Trim any oblique side arm whose square butt-end at the junction would poke past the far kerb of the through-street.
    const thruHalf = Math.max(thruA.half, thruB.half);
    const tx = thruA.heading[0], tz = thruA.heading[1];
    for (const s of arms) {
      if (s === thruA || s === thruB || s.end === -1) continue;
      const align = Math.abs(s.heading[0] * tx + s.heading[1] * tz);
      const poke = s.half * align;
      if (poke <= thruHalf - 0.04) continue;
      const sinT = Math.sqrt(Math.max(0.08, 1 - align * align));
      const needed = (poke - thruHalf + 0.12) / sinT;
      const maxInside = (thruHalf * 0.85) / sinT;
      const setback = Math.min(s.segLen * 0.45, maxInside, needed);
      if (setback > 0.04) {
        const adj = ensure(s.way, s.end);
        adj.setback = Math.max(adj.setback ?? 0, setback);
      }
    }
  }

  adjCache.set(ways, out);
  return out;
}

function trimLineStart(pts: readonly Point2[], setback: number): Point2[] {
  if (setback <= 1e-4 || pts.length < 2) return [...pts];
  let rem = setback;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!, b = pts[i + 1]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len > rem + 1e-4) {
      const t = rem / len;
      return [[a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], ...pts.slice(i + 1)];
    }
    rem -= len;
  }
  return [...pts];
}

function trimLineEnd(pts: readonly Point2[], setback: number): Point2[] {
  if (setback <= 1e-4 || pts.length < 2) return [...pts];
  return trimLineStart([...pts].reverse(), setback).reverse();
}

function sampleAtDist(pts: readonly Point2[], cum: readonly number[], dist: number): Point2 {
  for (let i = 0; i + 1 < cum.length; i++) {
    if (dist <= cum[i + 1]! + 1e-6) {
      const span = Math.max(1e-6, cum[i + 1]! - cum[i]!);
      const t = Math.max(0, Math.min(1, (dist - cum[i]!) / span));
      const a = pts[i]!, b = pts[i + 1]!;
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
  }
  return pts.at(-1)!;
}

/** Splits and eases a way's polyline + per-vertex half-widths when its endpoints have tapers or setbacks. */
// Enough straight pieces that the kerb turns at most about TAPER_TURN at each joint: a cosine ease over `len` that
// moves the kerb by `shift` leans out at most atan(pi / 2 * shift / len), and each of n pieces turns up to pi / n of that.
const TAPER_TURN = (4 * Math.PI) / 180;
const taperSteps = (len: number, shift: number): number =>
  Math.min(24, Math.max(3, Math.ceil((Math.PI * Math.atan((Math.PI / 2) * Math.abs(shift) / len)) / TAPER_TURN)));

export function taperedLine(
  line: readonly Point2[],
  baseHalf: number,
  adj: WayAdjustment | undefined,
): { points: Point2[]; halfs: number[] } | null {
  if (!adj || (!adj.start && !adj.end)) return null;
  let pts = [...line];
  if (adj.start?.setback) pts = trimLineStart(pts, adj.start.setback);
  if (adj.end?.setback) pts = trimLineEnd(pts, adj.end.setback);
  if (pts.length < 2) return null;

  const hasStartTaper = adj.start?.targetHalf !== undefined && (adj.start.taperLen ?? 0) > 0.1;
  const hasEndTaper = adj.end?.targetHalf !== undefined && (adj.end.taperLen ?? 0) > 0.1;
  if (!hasStartTaper && !hasEndTaper) {
    return { points: pts, halfs: pts.map(() => baseHalf) };
  }

  const cum: number[] = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
  }
  const total = cum.at(-1)!;
  if (total < 1e-4) return null;

  const stops = new Set<number>(cum);
  if (hasStartTaper) {
    const len = Math.min(adj.start!.taperLen!, total * 0.48), steps = taperSteps(len, adj.start!.targetHalf! - baseHalf);
    for (let k = 1; k <= steps; k++) stops.add((len * k) / steps);
  }
  if (hasEndTaper) {
    const len = Math.min(adj.end!.taperLen!, total * 0.48), steps = taperSteps(len, adj.end!.targetHalf! - baseHalf);
    for (let k = 1; k <= steps; k++) stops.add(total - (len * k) / steps);
  }
  const sorted = [...stops].sort((a, b) => a - b);
  const outPts: Point2[] = [];
  const halfs: number[] = [];
  const ease = (u: number): number => 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, u)));

  for (const d of sorted) {
    const p = sampleAtDist(pts, cum, d);
    const prev = outPts.at(-1);
    if (prev && Math.hypot(p[0] - prev[0], p[1] - prev[1]) < 1e-4) continue;
    let h = baseHalf;
    if (hasStartTaper) {
      const len = Math.min(adj.start!.taperLen!, total * 0.48);
      if (d < len) h = Math.min(h, adj.start!.targetHalf! + (baseHalf - adj.start!.targetHalf!) * ease(d / len));
    }
    if (hasEndTaper) {
      const len = Math.min(adj.end!.taperLen!, total * 0.48);
      const fromEnd = total - d;
      if (fromEnd < len) h = Math.min(h, adj.end!.targetHalf! + (baseHalf - adj.end!.targetHalf!) * ease(fromEnd / len));
    }
    outPts.push(p);
    halfs.push(h);
  }
  return outPts.length >= 2 ? { points: outPts, halfs } : null;
}

/** Left and right edges of a variable-width ribbon around `pts`, offset transversely by `offsetAt(half)`. */
export function variableRibbonEdges(
  pts: readonly Point2[],
  halfs: readonly number[],
  widthAt: (h: number) => number,
  offsetAt: (h: number) => number,
): [Point2[], Point2[]] {
  const n = pts.length, left: Point2[] = [], right: Point2[] = [];
  if (n < 2) return [left, right];
  const normal = (a: Point2, b: Point2): Point2 => {
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
    return [-dz / len, dx / len];
  };
  for (let i = 0; i < n; i++) {
    const p = pts[i]!;
    const nIn = i > 0 ? normal(pts[i - 1]!, p) : undefined;
    const nOut = i < n - 1 ? normal(p, pts[i + 1]!) : undefined;
    let mx = (nIn?.[0] ?? 0) + (nOut?.[0] ?? 0), mz = (nIn?.[1] ?? 0) + (nOut?.[1] ?? 0);
    const ml = Math.hypot(mx, mz) || 1;
    mx /= ml; mz /= ml;
    const ref = nOut ?? nIn!;
    const scale = 1 / Math.max(0.55, mx * ref[0] + mz * ref[1]);
    const h = halfs[i]!;
    const hw = widthAt(h), off = offsetAt(h);
    left.push([p[0] + mx * (off + hw) * scale, p[1] + mz * (off + hw) * scale]);
    right.push([p[0] + mx * (off - hw) * scale, p[1] + mz * (off - hw) * scale]);
  }
  return [left, right];
}
