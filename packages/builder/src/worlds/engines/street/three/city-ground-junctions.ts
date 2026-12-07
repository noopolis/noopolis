// Kerb-to-kerb road junction joins, tapered width/lane merges, and oblique butt-end trimming.
// Pure geometry writing into GroundSink, driven by map data and per-city norms in city.json.
import type { Point2 } from "../../../shared/layout/street-paths-graph.ts";
import { surfaceOf } from "../../../shared/three/ground-shader.ts";
import type { CityMap, MapWay } from "../layout/city-map-data.ts";
import { WAY_TUNNEL } from "../layout/city-map-format.ts";
import { cityRoadNorms } from "../layout/city-traffic-config.ts";
import { terrainLayerLift } from "./city-backdrop-terrain.ts";
import type { GroundSink } from "./city-backdrop-sink.ts";
import type { DetailIndex } from "./city-detail-index.ts";
import { KERB_WIDTH, SIDEWALK_WIDTH, SIDEWALK_Y, wayProfile, type WayProfile } from "./city-detail-streets.ts";
import { Layer, type GroundPalette, type Look } from "./city-ground-layers.ts";

export interface JunctionArm {
  readonly heading: Point2;
  readonly angle: number;
  readonly profile: WayProfile;
  readonly effectiveHalf: number;
  readonly segLen: number;
  readonly ccw: boolean;
  readonly cw: boolean;
  readonly mapped: boolean;
  readonly layer: number;
  readonly look: Look;
}

export interface EndAdjustment {
  targetHalf?: number;
  taperLen?: number;
  setback?: number;
}

export interface WayAdjustment {
  start?: EndAdjustment;
  end?: EndAdjustment;
}

const CARRIAGE_KINDS = new Set<MapWay["kind"]>(["main", "busway", "street", "service", "pedestrian"]);
const isCarriage = (way: MapWay): boolean => !(way.flags & WAY_TUNNEL) && way.points.length > 1 && CARRIAGE_KINDS.has(way.kind);
const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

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

/** Computes per-way endpoint width tapers (collinear merges) and oblique butt-end setbacks. */
export function wayAdjustmentsOf(ways: readonly MapWay[], mergeTaperRatio = 4.5): Map<MapWay, WayAdjustment> {
  const cached = adjCache.get(ways);
  if (cached) return cached;
  const nodes = new Map<string, { ways: Set<MapWay>; arms: NodeArm[] }>();
  for (const way of ways) {
    if (!isCarriage(way)) continue;
    const half = wayProfile(way).half;
    const pts = way.points;
    const wayLen = polylineLength(pts);
    for (let i = 0; i < pts.length; i++) {
      const at = pts[i]!;
      const key = Math.round(at[0] * 10) + "," + Math.round(at[1] * 10);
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

  const out = new Map<MapWay, WayAdjustment>();
  const ensure = (way: MapWay, end: 0 | 1): EndAdjustment => {
    let entry = out.get(way);
    if (!entry) out.set(way, (entry = {}));
    if (end === 0) return (entry.start ??= {});
    return (entry.end ??= {});
  };

  for (const node of nodes.values()) {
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

    // 2. Multi-arm junctions: detect collinear through-pair for width tapers and oblique butt-end trimming.
    let bestDot = -0.90;
    let thruA: NodeArm | undefined;
    let thruB: NodeArm | undefined;
    for (let i = 0; i < arms.length; i++) {
      for (let j = i + 1; j < arms.length; j++) {
        const a = arms[i]!, b = arms[j]!;
        const dot = a.heading[0] * b.heading[0] + a.heading[1] * b.heading[1];
        if (dot < bestDot) {
          bestDot = dot;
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
  const STEPS = 5;
  if (hasStartTaper) {
    const len = Math.min(adj.start!.taperLen!, total * 0.48);
    for (let k = 1; k <= STEPS; k++) stops.add((len * k) / STEPS);
  }
  if (hasEndTaper) {
    const len = Math.min(adj.end!.taperLen!, total * 0.48);
    for (let k = 1; k <= STEPS; k++) stops.add(total - (len * k) / STEPS);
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

// Clamped mitre intersection on the outer side of a turn from arm a CCW to arm b.
function outerMitre(at: Point2, a: JunctionArm, b: JunctionArm, extra: number): { from: Point2; to: Point2; tip: Point2 | null } {
  const ha = a.effectiveHalf + extra, hb = b.effectiveHalf + extra;
  const na: Point2 = [-a.heading[1], a.heading[0]], nb: Point2 = [b.heading[1], -b.heading[0]];
  const from: Point2 = [at[0] + na[0] * ha, at[1] + na[1] * ha];
  const to: Point2 = [at[0] + nb[0] * hb, at[1] + nb[1] * hb];
  const det = b.heading[0] * a.heading[1] - b.heading[1] * a.heading[0];
  if (Math.abs(det) < 0.05) return { from, to, tip: null };
  const rx = to[0] - from[0], rz = to[1] - from[1];
  const t = (-rx * b.heading[1] + b.heading[0] * rz) / det;
  if (t > 0.01 || -t > 3 * Math.max(ha, hb)) return { from, to, tip: null };
  let tx = from[0] + a.heading[0] * t, tz = from[1] + a.heading[1] * t;
  const maxReach = 1.42 * Math.max(ha, hb);
  const dx = tx - at[0], dz = tz - at[1], reach = Math.hypot(dx, dz);
  if (reach > maxReach && reach > 1e-6) {
    tx = at[0] + (dx / reach) * maxReach;
    tz = at[1] + (dz / reach) * maxReach;
  }
  return { from, to, tip: [tx, tz] };
}

function drawOuterCorner(
  sink: GroundSink,
  at: Point2,
  a: JunctionArm,
  b: JunctionArm,
  gap: number,
  layer: number,
  extra: number,
  height: number,
  part: Look,
  terrain: boolean,
  map?: CityMap,
): void {
  const surface = surfaceOf(part.surface, a.angle);
  const lift = terrain ? terrainLayerLift(layer) : 0;
  const p3 = (q: Point2): [number, number, number] => [q[0], height + lift + (terrain && map ? map.groundOffset(q[0], q[1]) : 0), q[1]];
  const { from, to, tip } = outerMitre(at, a, b, extra);
  const ha = a.effectiveHalf + extra, hb = b.effectiveHalf + extra;
  const ring: Point2[] = [];

  if (tip && Math.hypot(tip[0] - at[0], tip[1] - at[1]) > Math.max(ha, hb) + 0.03) {
    const dA = Math.hypot(from[0] - tip[0], from[1] - tip[1]);
    const dB = Math.hypot(to[0] - tip[0], to[1] - tip[1]);
    const pull = Math.min(dA * 0.45, dB * 0.45, 0.36 * Math.max(ha, hb));
    if (pull > 0.04) {
      const qA: Point2 = [tip[0] + ((from[0] - tip[0]) / dA) * pull, tip[1] + ((from[1] - tip[1]) / dA) * pull];
      const qB: Point2 = [tip[0] + ((to[0] - tip[0]) / dB) * pull, tip[1] + ((to[1] - tip[1]) / dB) * pull];
      ring.push(from, qA);
      for (let k = 1; k < 4; k++) {
        const t = k / 4, mt = 1 - t;
        ring.push([mt * mt * qA[0] + 2 * mt * t * tip[0] + t * t * qB[0], mt * mt * qA[1] + 2 * mt * t * tip[1] + t * t * qB[1]]);
      }
      ring.push(qB, to);
    } else {
      ring.push(from, tip, to);
    }
  } else {
    // Circular arc sweep from arm a's CCW normal to arm b's CW normal (handles slight bends and wide outer turns).
    const angA = Math.atan2(from[1] - at[1], from[0] - at[0]);
    const sweep = Math.max(0.02, gap - Math.PI);
    const steps = Math.max(2, Math.min(8, Math.ceil(sweep / 0.28)));
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const ang = angA + sweep * t;
      const r = ha + (hb - ha) * t;
      ring.push([at[0] + Math.cos(ang) * r, at[1] + Math.sin(ang) * r]);
    }
  }

  const center = p3(at);
  for (let k = 0; k + 1 < ring.length; k++) {
    sink.triangle(layer, center, p3(ring[k]!), p3(ring[k + 1]!), part.color, surface);
  }
}

function drawInnerFillet(
  sink: GroundSink,
  detail: DetailIndex,
  at: Point2,
  a: JunctionArm,
  b: JunctionArm,
  gap: number,
  kerbRadiusU: number,
  palette: GroundPalette,
  terrain: boolean,
  map?: CityMap,
): void {
  const ha = a.effectiveHalf, hb = b.effectiveHalf;
  const det = a.heading[0] * b.heading[1] - a.heading[1] * b.heading[0];
  if (det <= 0.15) return;
  const na: Point2 = [-a.heading[1], a.heading[0]], nb: Point2 = [b.heading[1], -b.heading[0]];
  const pax = at[0] + na[0] * ha, paz = at[1] + na[1] * ha;
  const pbx = at[0] + nb[0] * hb, pbz = at[1] + nb[1] * hb;
  const rx = pbx - pax, rz = pbz - paz;
  const ta = (rx * b.heading[1] - rz * b.heading[0]) / det;
  const tb = (rx * a.heading[1] - rz * a.heading[0]) / det;
  if (ta < -0.05 || tb < -0.05) return;

  const availA = Math.max(0, a.segLen * 0.72 - Math.max(0, ta));
  const availB = Math.max(0, b.segLen * 0.72 - Math.max(0, tb));
  const maxTan = Math.min(availA, availB);
  const halfGap = gap / 2;
  const localR = Math.min(kerbRadiusU, Math.max(1.15, 0.55 * (ha + hb)));
  const r = Math.min(localR, maxTan * Math.tan(halfGap));
  const spandrel = r * (1 / Math.sin(halfGap) - 1);
  if (r < 0.22 || spandrel < 0.08) return;

  const cx = pax + a.heading[0] * ta, cz = paz + a.heading[1] * ta;
  let bx = a.heading[0] + b.heading[0], bz = a.heading[1] + b.heading[1];
  const bl = Math.hypot(bx, bz) || 1;
  bx /= bl; bz /= bl;
  const distToCenter = r / Math.sin(halfGap);
  const ox = cx + bx * distToCenter, oz = cz + bz * distToCenter;
  const dTan = r / Math.tan(halfGap);
  const tax = cx + a.heading[0] * dTan, taz = cz + a.heading[1] * dTan;
  const tbx = cx + b.heading[0] * dTan, tbz = cz + b.heading[1] * dTan;
  const angA = Math.atan2(taz - oz, tax - ox);
  const angB = Math.atan2(tbz - oz, tbx - ox);
  const dAng = wrapAngle(angB - angA);
  const STEPS = 6;
  const arc: Point2[] = [];
  for (let k = 0; k <= STEPS; k++) {
    const ang = angA + (dAng * k) / STEPS;
    arc.push([ox + Math.cos(ang) * r, oz + Math.sin(ang) * r]);
  }

  const p3 = (q: Point2, height: number, layer: number): [number, number, number] => [
    q[0],
    height + (terrain ? terrainLayerLift(layer) : 0) + (terrain && map ? map.groundOffset(q[0], q[1]) : 0),
    q[1],
  ];

  const top = a.layer >= b.layer ? a : b;
  const y = Math.min(a.profile.y, b.profile.y);
  const roadSurface = surfaceOf(top.look.surface, a.angle);
  const corner3 = p3([cx, cz], y, top.layer);
  for (let k = 0; k < STEPS; k++) {
    sink.triangle(top.layer, corner3, p3(arc[k]!, y, top.layer), p3(arc[k + 1]!, y, top.layer), top.look.color, roadSurface);
  }

  if (a.ccw && b.cw) {
    const midPt = arc[STEPS >> 1]!;
    if (a.mapped || b.mapped || !detail.nearQuay(midPt[0], midPt[1], 0.9)) {
      const band = (layer: number, bandW: number, part: Look): void => {
        const innerR = Math.max(0.02, r - bandW);
        const surf = surfaceOf(part.surface, a.angle);
        for (let k = 0; k < STEPS; k++) {
          const a0 = angA + (dAng * k) / STEPS, a1 = angA + (dAng * (k + 1)) / STEPS;
          const out0 = arc[k]!, out1 = arc[k + 1]!;
          const in0: Point2 = [ox + Math.cos(a0) * innerR, oz + Math.sin(a0) * innerR];
          const in1: Point2 = [ox + Math.cos(a1) * innerR, oz + Math.sin(a1) * innerR];
          sink.quad(layer, p3(out0, SIDEWALK_Y, layer), p3(out1, SIDEWALK_Y, layer), p3(in1, SIDEWALK_Y, layer), p3(in0, SIDEWALK_Y, layer), part.color, surf);
        }
      };
      band(Layer.sidewalk, SIDEWALK_WIDTH, palette.sidewalk);
      band(Layer.kerb, KERB_WIDTH, palette.kerb);
    }
  }
}

/** Draws both inner kerb-to-kerb fillets and smooth rounded outer corners for a list of junctions. */
export function drawSmoothJunctions(
  sink: GroundSink,
  detail: DetailIndex,
  junctions: readonly { readonly at: Point2; readonly arms: readonly JunctionArm[] }[],
  palette: GroundPalette,
  map?: CityMap,
): void {
  const terrain = !!map?.hasTerrain;
  const { kerbRadiusU } = cityRoadNorms(map?.city);
  for (const { at, arms } of junctions) {
    for (let i = 0; i < arms.length; i++) {
      const a = arms[i]!, b = arms[(i + 1) % arms.length]!;
      let gap = b.angle - a.angle;
      if (gap <= 0) gap += 2 * Math.PI;
      if (gap > 0.28 && gap < Math.PI - 0.15) {
        drawInnerFillet(sink, detail, at, a, b, gap, kerbRadiusU, palette, terrain, map);
        continue;
      }
      if (gap > Math.PI + 0.015) {
        const y = Math.min(a.profile.y, b.profile.y), top = a.layer >= b.layer ? a : b;
        if (a.ccw && b.cw) {
          const { tip } = outerMitre(at, a, b, SIDEWALK_WIDTH);
          const probe = tip ?? at;
          if (a.mapped || b.mapped || !detail.nearQuay(probe[0], probe[1], 0.9)) {
            drawOuterCorner(sink, at, a, b, gap, Layer.sidewalk, SIDEWALK_WIDTH, SIDEWALK_Y, palette.sidewalk, terrain, map);
            drawOuterCorner(sink, at, a, b, gap, Layer.kerb, KERB_WIDTH, SIDEWALK_Y, palette.kerb, terrain, map);
          }
        }
        drawOuterCorner(sink, at, a, b, gap, top.layer, 0, y, top.look, terrain, map);
      }
    }
  }
}
