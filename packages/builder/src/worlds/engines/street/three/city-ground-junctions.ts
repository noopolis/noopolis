// Kerb-to-kerb road junction joins: inner circular kerb fillets and smooth rounded outer corners.
// Pure geometry writing into GroundSink, driven by map data and per-city norms in city.json.
import type { Point2 } from "../../../shared/layout/index.ts";
import { surfaceOf } from "../../../shared/three/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { RAISED_KERB_EXTRA, RAISED_KERB_SCALE, RAISED_SIDEWALK_LIFT } from "../layout/city-ground-level.ts";
import { cityRoadNorms } from "../layout/city-traffic-config.ts";
import { terrainLayerLift } from "./city-backdrop-terrain.ts";
import type { GroundSink, Rgb } from "./city-backdrop-sink.ts";
import type { DetailIndex } from "./city-detail-index.ts";
import { KERB_WIDTH, SIDEWALK_WIDTH, SIDEWALK_Y, kerbedReturn, type WayProfile } from "./city-detail-streets.ts";
import { Layer, type GroundPalette, type Look } from "./city-ground-layers.ts";
import { FILLET_STEPS, filletArc, innerCorner, junctionCore, type CoreArm } from "./city-junction-cores.ts";

export interface JunctionArm extends CoreArm {
  readonly heading: Point2;
  readonly angle: number;
  readonly profile: WayProfile;
  readonly effectiveHalf: number;
  readonly segLen: number;
  readonly ccw: boolean;
  readonly cw: boolean;
  readonly mapped: boolean;
  // Whether the way runs away from the junction along this arm.
  readonly forward: boolean;
  // How far back from the junction the ground trims the way's own ribbon.
  readonly setback: number;
  readonly layer: number;
  look: Look;
  readonly wayIndex?: number | undefined;
  readonly wayKind?: "main" | "busway" | "street" | "service" | "pedestrian" | undefined;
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

// The junction's own carriageway between its drivable arms, each out to its mouth, under the ribbons that meet there:
// where a ribbon is tapered or set back at the junction, this keeps the road whole. Each arm's own width runs from the
// middle out to its mouth, where its ribbon starts; a street traffic does not drive (a pedestrian street) keeps its own
// ground there, under the road.
function drawCoreFill(sink: GroundSink, at: Point2, arms: readonly JunctionArm[], kerbRadiusU: number, terrain: boolean, map?: CityMap): void {
  const core = junctionCore(at, arms, kerbRadiusU);
  if (!core) return;
  let top = arms[0]!;
  for (const arm of arms) if (arm.layer > top.layer) top = arm;
  const y = Math.min(...arms.map((arm) => arm.profile.y)), surface = surfaceOf(top.look.surface, top.angle);
  const p3 = (q: Point2): [number, number, number] =>
    [q[0], y + (terrain ? terrainLayerLift(top.layer) + (map ? map.groundOffset(q[0], q[1]) : 0) : 0), q[1]];
  // (A fan with no area is left out: where a return ends at the middle, its foot and its mouth are one point.)
  const fan = (a: Point2, b: Point2, layer = top.layer, color = top.look.color, face = surface): void => {
    if (Math.abs((a[0] - at[0]) * (b[1] - at[1]) - (a[1] - at[1]) * (b[0] - at[0])) > 1e-6) sink.triangle(layer, p3(at), p3(a), p3(b), color, face);
  };
  // Each arm's mouth, then round the kerb return's arc (not to the sharp corner it cuts) to the next arm's.
  const n = arms.length, mouth = (i: number): [Point2, Point2] => {
    const { heading: [hx, hz], effectiveHalf: half } = arms[i]!, [cw, ccw] = core.sides[i]!;
    return [[at[0] + hx * cw + hz * half, at[1] + hz * cw - hx * half], [at[0] + hx * ccw - hz * half, at[1] + hz * ccw + hx * half]];
  };
  // An arm's own width from the middle out to its mouth: in by each kerb line from where it passes the middle, out
  // along it past a return that ends short of the mouth, and across.
  const own = (i: number, [inR, inL] = [arms[i]!.effectiveHalf, arms[i]!.effectiveHalf]): Point2[] => {
    const { heading: [hx, hz] } = arms[i]!, reach = core.mouths[i]!, [right, left] = mouth(i), [cw, ccw] = core.sides[i]!;
    return [[at[0] + hz * inR, at[1] - hx * inR], right, [right[0] + hx * (reach - cw), right[1] + hz * (reach - cw)],
      [left[0] + hx * (reach - ccw), left[1] + hz * (reach - ccw)], left, [at[0] - hz * inL, at[1] + hx * inL]];
  };
  // How far a street's own width may reach out across the middle beside the next street round, `step` arms on: no
  // further than that street's far kerb where the two part at a sharp angle (a broad pedestrian street beside a narrow
  // road would pave over the kerb return beyond it).
  const across = (i: number, step: 1 | -1): number => {
    const arm = arms[i]!, next = arms[(i + step + n) % n]!, gap = Math.abs(Math.atan2(Math.sin(next.angle - arm.angle), Math.cos(next.angle - arm.angle)));
    return next.profile.drivable && gap < Math.PI / 2 ? Math.min(arm.effectiveHalf, next.effectiveHalf / Math.cos(gap)) : arm.effectiveHalf;
  };
  const fill = (ring: readonly Point2[], layer?: number, color?: Rgb, face?: number): void => {
    for (let k = 0; k + 1 < ring.length; k++) fan(ring[k]!, ring[k + 1]!, layer, color, face);
  };
  // Under the road: the streets traffic does not drive, in their own ground.
  arms.forEach((arm, i) => {
    if (!arm.profile.drivable) fill(own(i, [across(i, -1), across(i, 1)]), arm.layer, arm.look.color, surfaceOf(arm.look.surface, arm.angle));
  });
  for (let i = 0; i < n; i++) {
    const b = arms[(i + 1) % n]!, [, left] = mouth(i), corner = core.corners[i];
    if (!arms[i]!.profile.drivable) continue;
    fill(own(i));
    if (!b.profile.drivable) continue;
    const right = mouth((i + 1) % n)[0];
    fill([left, ...(corner ? (corner.fillet ? filletArc(corner.fillet, FILLET_STEPS) : [corner.corner]) : kerbsMeet(at, left, arms[i]!, right, b)), right]);
  }
  // An arm trimmed back past its mouth: from the mouth out to where its ribbon starts, in its own surface.
  arms.forEach(({ heading: [hx, hz], effectiveHalf: half, setback, profile, layer, look, angle }, i) => {
    const [cw, ccw] = core.sides[i]!, reach = setback + 0.05;
    if (reach <= Math.min(cw, ccw)) return;
    const p = (t: number, w: number): [number, number, number] => p3([at[0] + hx * t - hz * w, at[1] + hz * t + hx * w]);
    const [l, c, f] = profile.drivable ? [top.layer, top.look.color, surface] : [layer, look.color, surfaceOf(look.surface, angle)];
    sink.quad(l, p(cw, -half), p(Math.max(reach, cw), -half), p(Math.max(reach, ccw), half), p(ccw, half), c, f);
  });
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
  const inner = innerCorner(at, a, b, gap, kerbRadiusU), fillet = inner?.fillet;
  if (!inner || !fillet) return;
  const arc = filletArc(fillet, FILLET_STEPS);

  const p3 = (q: Point2, height: number, layer: number): [number, number, number] => [
    q[0],
    height + (terrain ? terrainLayerLift(layer) : 0) + (terrain && map ? map.groundOffset(q[0], q[1]) : 0),
    q[1],
  ];

  const top = a.layer >= b.layer ? a : b;
  const y = Math.min(a.profile.y, b.profile.y);
  const roadSurface = surfaceOf(top.look.surface, a.angle);
  const corner3 = p3(inner.corner, y, top.layer);
  for (let k = 0; k < FILLET_STEPS; k++) {
    sink.triangle(top.layer, corner3, p3(arc[k]!, y, top.layer), p3(arc[k + 1]!, y, top.layer), top.look.color, roadSurface);
  }

  if (!kerbedReturn(detail, a, b, fillet)) return;
  const walkY = palette.raisedSidewalks ? SIDEWALK_Y + RAISED_SIDEWALK_LIFT : SIDEWALK_Y;
  const kerbW = palette.raisedSidewalks ? KERB_WIDTH * RAISED_KERB_SCALE : KERB_WIDTH;
  const kerbY = walkY + (palette.raisedSidewalks ? RAISED_KERB_EXTRA : 0);
  const band = (layer: number, bandW: number, height: number, part: Look): void => {
    const inside = filletArc(fillet, FILLET_STEPS, Math.max(0.02, fillet.r - bandW));
    const surf = surfaceOf(part.surface, a.angle);
    for (let k = 0; k < FILLET_STEPS; k++) {
      sink.quad(layer, p3(arc[k]!, height, layer), p3(arc[k + 1]!, height, layer), p3(inside[k + 1]!, height, layer), p3(inside[k]!, height, layer),
        part.color, surf);
    }
  };
  band(Layer.sidewalk, SIDEWALK_WIDTH, walkY, palette.sidewalk);
  band(Layer.kerb, kerbW, kerbY, palette.kerb);
}

/** Draws both inner kerb-to-kerb fillets and smooth rounded outer corners for a list of junctions. */
export function* drawSmoothJunctions(
  sink: GroundSink,
  detail: DetailIndex,
  junctions: readonly { readonly at: Point2; readonly arms: readonly JunctionArm[] }[],
  palette: GroundPalette,
  map?: CityMap,
): Generator<void, void, void> {
  const terrain = !!map?.hasTerrain;
  const { kerbRadiusU } = cityRoadNorms(map?.city);
  for (const [index, { at, arms }] of junctions.entries()) {
    if (index && index % 4 === 0) yield;
    drawCoreFill(sink, at, arms, kerbRadiusU, terrain, map);
    for (let i = 0; i < arms.length; i++) {
      const a = arms[i]!, b = arms[(i + 1) % arms.length]!;
      let gap = b.angle - a.angle;
      if (gap <= 0) gap += 2 * Math.PI;
      if (gap < Math.PI - 0.15) {
        drawInnerFillet(sink, detail, at, a, b, gap, kerbRadiusU, palette, terrain, map);
        continue;
      }
      if (gap > Math.PI + 0.015) {
        const y = Math.min(a.profile.y, b.profile.y), top = a.layer >= b.layer ? a : b;
        if (a.ccw && b.cw) {
          const { tip } = outerMitre(at, a, b, SIDEWALK_WIDTH);
          const probe = tip ?? at;
          if (a.mapped || b.mapped || !detail.nearQuay(probe[0], probe[1], 0.9)) {
            const walkY = palette.raisedSidewalks ? SIDEWALK_Y + RAISED_SIDEWALK_LIFT : SIDEWALK_Y;
            const kerbW = palette.raisedSidewalks ? KERB_WIDTH * RAISED_KERB_SCALE : KERB_WIDTH;
            const kerbY = walkY + (palette.raisedSidewalks ? RAISED_KERB_EXTRA : 0);
            drawOuterCorner(sink, at, a, b, gap, Layer.sidewalk, SIDEWALK_WIDTH, walkY, palette.sidewalk, terrain, map);
            drawOuterCorner(sink, at, a, b, gap, Layer.kerb, kerbW, kerbY, palette.kerb, terrain, map);
          }
        }
        drawOuterCorner(sink, at, a, b, gap, top.layer, 0, y, top.look, terrain, map);
      }
    }
  }
}

// Where two streets meet almost straight on (too shallow a bend for a corner of their own), the point their kerb lines
// cross on the inside of the bend, so the road between their mouths keeps inside both kerbs rather than cutting
// straight across past them; none on the outside of the bend, where the kerbs part.
// (Only beside the middle: two kerbs a width step apart can cross far behind it.)
function kerbsMeet(at: Point2, left: Point2, a: JunctionArm, right: Point2, b: JunctionArm): Point2[] {
  const [ax, az] = a.heading, [bx, bz] = b.heading, det = ax * bz - az * bx;
  if (det <= 1e-6) return [];
  const rx = right[0] - left[0], rz = right[1] - left[1], ta = (rx * bz - rz * bx) / det, tb = (rx * az - rz * ax) / det;
  const meet: Point2 = [left[0] + ax * ta, left[1] + az * ta];
  const near = Math.hypot(meet[0] - at[0], meet[1] - at[1]) <= 1.5 * Math.max(a.effectiveHalf, b.effectiveHalf);
  return ta < 0 && tb < 0 && near ? [meet] : [];
}
