// Shared classical, baroque and interior primitives for Berlin's Museum Island and Neue Synagoge landmarks.
import { illuminated, type CitySolids, type Material } from "../../../shared/layout/city-solids.ts";
import { inFootprint } from "../../../shared/layout/footprint-geometry.ts";
import type { PlaceFrame } from "../../../shared/layout/place-frame.ts";
import { facing, lathe, polygon } from "./amsterdam-landmark-kit.ts";
import { metres } from "./berlin-landmark-civic.ts";
import { room } from "./city-map-rooms.ts";
import { BERLIN_PALETTE as P } from "./skin-berlin-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";
import type { StreetRoom } from "./street-scene.ts";

export const FLOOR_Y = 0.136;
export const TAU = Math.PI * 2;

export const roomCycle = (names: readonly (readonly [string, string])[]) => (_floor: number, slot: number): StreetRoom =>
  room(...names[slot % names.length]!);

export const insidePlan = (frame: PlaceFrame, x: number, z: number, pad = 0.25): boolean =>
  [[0, 0], [pad, 0], [-pad, 0], [0, pad], [0, -pad]].every(([dx, dz]) => inFootprint([x + dx!, z + dz!], frame.rings));

export const hallBoxOf = (frame: PlaceFrame) => {
  const [z0, z1] = frame.layout.hall, [x0, x1] = frame.layout.hallRun;
  return { x0, x1, z0, z1, midX: (x0 + x1) / 2, midZ: (z0 + z1) / 2, spanX: x1 - x0, spanZ: z1 - z0 };
};

export function safeRing(
  m: CitySolids, frame: PlaceFrame, x: number, z: number, r0: number, r1: number, y: number, color: Material, sides = 24,
): void {
  for (let i = 0; i < sides; i++) {
    const a = i * TAU / sides, b = (i + 1) * TAU / sides;
    const p = (r: number, t: number): Point3 => [x + r * Math.cos(t), y, z + r * Math.sin(t)];
    const pts = [p(r0, a), p(r1, a), p(r1, b), p(r0, b)];
    if (pts.every(([px, , pz]) => insidePlan(frame, px!, pz!, 0.05))) m.face(pts, color);
  }
}

export function hallSlabs(m: CitySolids, frame: PlaceFrame, c0: Material, c1: Material, step = 1.4): void {
  const { x0, x1, z0, z1 } = hallBoxOf(frame);
  for (let x = x0 + 0.1, row = 0; x + step < x1; x += step, row++) {
    for (let z = z0 + 0.1, col = 0; z + step < z1; z += step, col++) {
      const cx = x + step / 2, cz = z + step / 2;
      if (insidePlan(frame, cx, cz, step * 0.48)) {
        m.face([[x, FLOOR_Y, z], [x + step - 0.03, FLOOR_Y, z], [x + step - 0.03, FLOOR_Y, z + step - 0.03], [x, FLOOR_Y, z + step - 0.03]],
          (row + col) % 2 === 0 ? c0 : c1);
      }
    }
  }
}

/** Classical Ionic column with Attic base, tapered shaft and volute capital. */
export function ionicCol(m: CitySolids, x: number, z: number, y0: number, y1: number, r: number, color: Material, plinth: Material = P.plinth): void {
  const capH = r * 0.95, shaftTop = y1 - capH;
  m.box(x, y0, z, r * 2.45, r * 0.45, r * 2.45, plinth);
  lathe(m, x, z, [[r * 0.96, y0 + r * 0.45], [r * 0.88, (y0 + shaftTop) * 0.55], [r * 0.78, shaftTop], [r * 1.12, y1]], 10, color);
  m.box(x, shaftTop + capH * 0.45, z, r * 2.4, capH * 0.48, r * 1.65, color);
}

/** Taller Corinthian column with flaring bell capital and moulded abacus. */
export function corinthianCol(
  m: CitySolids, x: number, z: number, y0: number, y1: number, r: number, color: Material, plinth: Material = P.plinth,
): void {
  const capH = r * 1.45, shaftTop = y1 - capH;
  m.box(x, y0, z, r * 2.5, r * 0.5, r * 2.5, plinth);
  lathe(m, x, z, [
    [r * 0.96, y0 + r * 0.5], [r * 0.9, (y0 + shaftTop) * 0.5], [r * 0.8, shaftTop],
    [r * 0.95, shaftTop + capH * 0.45], [r * 1.22, y1 - r * 0.2], [r * 1.15, y1],
  ], 10, color);
  m.box(x, y1 - r * 0.24, z, r * 2.5, r * 0.24, r * 2.5, color);
}

/** A triangular classical pediment built over an arbitrary oriented span centred at (cx, cz) facing `out`. */
export function pedimentSpan(
  m: CitySolids, cx: number, cz: number, along: Point2, out: Point2, width: number, y: number, rise: number,
  wall: Material, trim: Material, tymp: Material, depth = 0.2,
): void {
  const half = width / 2;
  const at = (s: number, h: number, o: number): Point3 => [
    cx + along[0] * s + out[0] * o, y + h, cz + along[1] * s + out[1] * o,
  ];
  const fl = facing(out), bl = facing([-out[0], -out[1]]);
  m.face([at(-half, 0, depth), at(half, 0, depth), at(0, rise, depth)], wall, fl);
  m.face([at(-half, 0, -depth), at(0, rise, -depth), at(half, 0, -depth)], wall, bl);
  m.face([at(-half + 0.4, 0.22, depth + 0.06), at(half - 0.4, 0.22, depth + 0.06), at(0, rise - 0.42, depth + 0.06)], tymp, fl + 0.04);
  for (const side of [-1, 1]) {
    m.face([
      at(side * (half + 0.22), -0.05, depth + 0.14), at(0, rise + 0.14, depth + 0.14),
      at(0, rise - 0.12, depth + 0.14), at(side * (half - 0.1), 0.1, depth + 0.14),
    ], trim, fl + 0.06);
  }
}

/** Bronze equestrian statue on a stepped stone pedestal, facing along `fwd` (unit vector). */
export function equestrianStatue(
  m: CitySolids, x: number, z: number, baseY: number, fwd: Point2, scale = 1, bronze: Material = P.bronze, stone: Material = P.sandstoneWarm,
): void {
  const yaw = Math.atan2(fwd[1], fwd[0]);
  const at = (f: number, s: number): Point2 => [x + fwd[0] * f - fwd[1] * s, z + fwd[1] * f + fwd[0] * s];
  const pedH = metres(3.6) * scale;
  // Stepped stone pedestal.
  m.box(x, baseY, z, metres(4.4) * scale, metres(0.7) * scale, metres(3.4) * scale, P.plinth, yaw);
  m.box(x, baseY + metres(0.7) * scale, z, metres(3.4) * scale, pedH - metres(1.1) * scale, metres(2.5) * scale, stone, yaw);
  m.box(x, baseY + pedH - metres(0.4) * scale, z, metres(3.8) * scale, metres(0.4) * scale, metres(2.8) * scale, P.sandstonePale, yaw);
  // Horse body, legs, neck/head and mounted rider in dark patinated bronze.
  const y0 = baseY + pedH;
  m.box(x, y0 + metres(1.25) * scale, z, metres(2.4) * scale, metres(0.95) * scale, metres(0.78) * scale, bronze, yaw);
  for (const [lf, ls] of [[-0.85, -0.25], [-0.85, 0.25], [0.8, -0.25]] as const) {
    const [lx, lz] = at(metres(lf) * scale, metres(ls) * scale);
    m.box(lx, y0, lz, metres(0.28) * scale, metres(1.3) * scale, metres(0.28) * scale, bronze, yaw);
  }
  // Raised foreleg.
  const [rfx, rfz] = at(metres(1.15) * scale, metres(0.25) * scale);
  m.box(rfx, y0 + metres(0.55) * scale, rfz, metres(0.65) * scale, metres(0.26) * scale, metres(0.26) * scale, bronze, yaw);
  // Neck and head.
  const [nx, nz] = at(metres(1.15) * scale, 0);
  m.box(nx, y0 + metres(1.9) * scale, nz, metres(0.72) * scale, metres(1.25) * scale, metres(0.52) * scale, bronze, yaw);
  const [hx, hz] = at(metres(1.55) * scale, 0);
  m.box(hx, y0 + metres(2.75) * scale, hz, metres(0.78) * scale, metres(0.42) * scale, metres(0.44) * scale, bronze, yaw);
  // Rider torso and head.
  const [rx, rz] = at(-metres(0.1) * scale, 0);
  lathe(m, rx, rz, [
    [metres(0.44) * scale, y0 + metres(2.1) * scale],
    [metres(0.36) * scale, y0 + metres(3.3) * scale],
    [metres(0.22) * scale, y0 + metres(3.75) * scale],
    [0, y0 + metres(3.95) * scale],
  ], 8, bronze);
}

/** Interior coffered Pantheon-style dome ring floating over a rotunda gallery floor (Altes Museum, Bode-Museum). */
export function cofferedDomeCap(
  m: CitySolids, frame: PlaceFrame, cx: number, cz: number, radius: number, springY: number, apexY: number,
  shellColor: Material, cofferColor: Material, oculusColor: Material, tiers = 4, segments = 16,
): void {
  const pt = (t: number, a: number): Point3 => {
    const phi = t * Math.PI * 0.42;
    const r = radius * Math.cos(phi);
    const y = springY + (apexY - springY) * Math.sin(phi);
    return [cx + r * Math.cos(a), y, cz + r * Math.sin(a)];
  };
  for (let tier = 0; tier < tiers; tier++) {
    const t0 = tier / tiers, t1 = (tier + 1) / tiers;
    for (let i = 0; i < segments; i++) {
      const a0 = i * TAU / segments, a1 = (i + 1) * TAU / segments;
      const p00 = pt(t0, a0), p01 = pt(t0, a1), p11 = pt(t1, a1), p10 = pt(t1, a0);
      if (![p00, p01, p11, p10].every(([px, , pz]) => insidePlan(frame, px!, pz!, 0.04))) continue;
      // Outer shell band + recessed inner coffer tile.
      m.face([p00, p01, p11, p10], shellColor, 0.92);
      const ca0 = a0 + (a1 - a0) * 0.18, ca1 = a1 - (a1 - a0) * 0.18;
      const ct0 = t0 + (t1 - t0) * 0.18, ct1 = t1 - (t1 - t0) * 0.18;
      const q00 = pt(ct0, ca0), q01 = pt(ct0, ca1), q11 = pt(ct1, ca1), q10 = pt(ct1, ca0);
      m.face([q00, q10, q11, q01], cofferColor, 0.86);
    }
  }
  // Central bright glazed oculus ring.
  const ocR = radius * Math.cos(Math.PI * 0.42);
  const ocPts = polygon(cx, cz, ocR, segments).map(([px, pz]): Point3 => [px, apexY, pz]);
  if (ocPts.every(([px, , pz]) => insidePlan(frame, px!, pz!, 0.04))) {
    for (let i = 0; i < segments; i++) {
      const a = ocPts[i]!, b = ocPts[(i + 1) % segments]!;
      m.face([[cx, apexY + 0.04, cz], a, b], illuminated(oculusColor, true), 1);
    }
  }
}
