// Kerb-to-kerb road junction joins: inner circular kerb fillets and smooth rounded outer corners.
// Pure geometry writing into GroundSink, driven by map data and per-city norms in city.json.
import type { Point2 } from "../../../shared/layout/street-paths-graph.ts";
import { surfaceOf } from "../../../shared/three/ground-shader.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { cityRoadNorms } from "../layout/city-traffic-config.ts";
import { terrainLayerLift } from "./city-backdrop-terrain.ts";
import type { GroundSink } from "./city-backdrop-sink.ts";
import type { DetailIndex } from "./city-detail-index.ts";
import { KERB_WIDTH, SIDEWALK_WIDTH, SIDEWALK_Y, type WayProfile } from "./city-detail-streets.ts";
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

const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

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
      for (let k = 1; k < 3; k++) {
        const t = k / 3, mt = 1 - t;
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
  const STEPS = 4;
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
      const walkY = palette.raisedSidewalks ? SIDEWALK_Y + 0.085 : SIDEWALK_Y;
      const kerbW = palette.raisedSidewalks ? KERB_WIDTH * 1.85 : KERB_WIDTH;
      const kerbY = walkY + (palette.raisedSidewalks ? 0.004 : 0);
      const band = (layer: number, bandW: number, height: number, part: Look): void => {
        const innerR = Math.max(0.02, r - bandW);
        const surf = surfaceOf(part.surface, a.angle);
        for (let k = 0; k < STEPS; k++) {
          const a0 = angA + (dAng * k) / STEPS, a1 = angA + (dAng * (k + 1)) / STEPS;
          const out0 = arc[k]!, out1 = arc[k + 1]!;
          const in0: Point2 = [ox + Math.cos(a0) * innerR, oz + Math.sin(a0) * innerR];
          const in1: Point2 = [ox + Math.cos(a1) * innerR, oz + Math.sin(a1) * innerR];
          sink.quad(layer, p3(out0, height, layer), p3(out1, height, layer), p3(in1, height, layer), p3(in0, height, layer), part.color, surf);
        }
      };
      band(Layer.sidewalk, SIDEWALK_WIDTH, walkY, palette.sidewalk);
      band(Layer.kerb, kerbW, kerbY, palette.kerb);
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
            const walkY = palette.raisedSidewalks ? SIDEWALK_Y + 0.085 : SIDEWALK_Y;
            const kerbW = palette.raisedSidewalks ? KERB_WIDTH * 1.85 : KERB_WIDTH;
            const kerbY = walkY + (palette.raisedSidewalks ? 0.004 : 0);
            drawOuterCorner(sink, at, a, b, gap, Layer.sidewalk, SIDEWALK_WIDTH, walkY, palette.sidewalk, terrain, map);
            drawOuterCorner(sink, at, a, b, gap, Layer.kerb, kerbW, kerbY, palette.kerb, terrain, map);
          }
        }
        drawOuterCorner(sink, at, a, b, gap, top.layer, 0, y, top.look, terrain, map);
      }
    }
  }
}
