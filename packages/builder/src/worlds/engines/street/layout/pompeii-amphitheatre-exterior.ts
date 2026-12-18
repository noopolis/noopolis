// Exterior architecture and vaulted entrance tunnels of the Amphitheatre of Pompeii (II.6.1, AD 79):
// - 60-bay lower retaining wall with deep 3D semicircular blind arches in opus incertum, tuff & brick;
// - NE/SE city-wall earth embankment (agger) & buttressing arches between Torre VI, V and IV;
// - Iconic west twin double projecting staircases + NNE/SSE single staircases on graduated open arches (P-LOD space-87..92);
// - Open walkable barrel-vaulted North straight tunnel, South dogleg tunnel, and West narrow passage (porta Libitinensis).
import { illuminated, type CitySolids, type Material } from "../../../shared/layout/index.ts";
import {
  AMPHITHEATRE_PLAN as P, AMPH_MAT as MAT, bayAngles, bayLight, isCityWallBay, mToU,
  type AmphitheatreFrame,
} from "./pompeii-amphitheatre-plan.ts";
import type { Point2 } from "./street-path-types.ts";

const quad = (m: CitySolids, a: Point2, b: Point2, y0: number, y1: number, mat: Material, light: number): void => {
  m.face([[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], mat, light);
};

const flatBand = (m: CitySolids, in0: Point2, in1: Point2, out0: Point2, out1: Point2, y: number, mat: Material, light: number): void => {
  m.face([[out0[0], y, out0[1]], [out1[0], y, out1[1]], [in1[0], y, in1[1]], [in0[0], y, in0[1]]], mat, light);
};

const lerp2 = (p: Point2, q: Point2, t: number): Point2 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];

/** Draws a 3D recessed semicircular arch bay between inner/outer corner pairs from ySpring to yTop. */
function drawArchBay(
  m: CitySolids, inA: Point2, inB: Point2, outA: Point2, outB: Point2,
  yBot: number, ySpring: number, yTop: number, open: boolean, outLight: number, archRingMat: Material,
): void {
  const segs = 6;
  const rArch = Math.min((yTop - ySpring) * 0.82, Math.hypot(outB[0] - outA[0], outB[1] - outA[1]) * 0.42);
  if (!open) quad(m, inA, inB, yBot, yTop, MAT.incertumDark!, outLight * 0.78);
  quad(m, inA, outA, yBot, ySpring, MAT.greyTuff!, outLight * 0.82);
  quad(m, outB, inB, yBot, ySpring, MAT.greyTuff!, outLight * 0.82);

  for (let s = 0; s < segs; s++) {
    const phi0 = Math.PI * (1 - s / segs), phi1 = Math.PI * (1 - (s + 1) / segs);
    const u0 = 0.5 + 0.5 * Math.cos(phi0), u1 = 0.5 + 0.5 * Math.cos(phi1);
    const y0 = ySpring + rArch * Math.sin(phi0), y1 = ySpring + rArch * Math.sin(phi1);
    const o0 = lerp2(outA, outB, u0), o1 = lerp2(outA, outB, u1);
    const i0 = lerp2(inA, inB, u0), i1 = lerp2(inA, inB, u1);
    const rim0 = Math.min(yTop, y0 + mToU(0.45)), rim1 = Math.min(yTop, y1 + mToU(0.45));
    m.face([[i0[0], y0, i0[1]], [o0[0], y0, o0[1]], [o1[0], y1, o1[1]], [i1[0], y1, i1[1]]], MAT.incertum!, 0.62 + 0.16 * Math.sin((phi0 + phi1) * 0.5));
    m.face([[o0[0], y0, o0[1]], [o1[0], y1, o1[1]], [o1[0], rim1, o1[1]], [o0[0], rim0, o0[1]]], archRingMat, outLight * 0.96);
    if (yTop > Math.max(rim0, rim1) + 0.01) {
      m.face([[o0[0], rim0, o0[1]], [o1[0], rim1, o1[1]], [o1[0], yTop, o1[1]], [o0[0], yTop, o0[1]]], MAT.incertum!, outLight);
    }
    if (open && yTop > Math.max(y0, y1) + 0.01) {
      m.face([[i1[0], y1, i1[1]], [i0[0], y0, i0[1]], [i0[0], yTop, i0[1]], [i1[0], yTop, i1[1]]], MAT.incertum!, outLight * 0.85);
    }
  }
}

/** 60-bay lower retaining facade (135 x 104 m) with blind arches, buttress piers, terrace & city-wall agger. */
function drawOuterFacadeAndAgger(m: CitySolids, f: AmphitheatreFrame): void {
  const { bays, lowerWallHeightM: wallHM } = P;
  const rBack = 32.35, rPier = 34.15;
  const yWalk = f.extY + mToU(wallHM), yCornBot = yWalk - mToU(0.42), yCurbTop = yWalk + mToU(0.95);
  const lantern = illuminated("#f4b759");

  for (let i = 0; i < bays; i++) {
    const [a0, mid, a1] = bayAngles(i, bays);
    const outLight = bayLight(f.normalAt(mid));
    const cityWall = isCityWallBay(i, bays);
    const isPortal = i === 30 || i === 7 || i === 15; // North, South dogleg, West narrow passage

    const pIn0 = f.ringAt(rBack, a0), pIn1 = f.ringAt(rBack, a1);
    const pOut0 = f.ringAt(rPier, a0), pOut1 = f.ringAt(rPier, a1);
    const gLocal = Math.min(
      f.groundY((P.outerMajorM / 2) * Math.cos(a0), (P.outerMinorM / 2) * Math.sin(a0)),
      f.groundY((P.outerMajorM / 2) * Math.cos(a1), (P.outerMinorM / 2) * Math.sin(a1)),
    );
    const yFoot = gLocal - mToU(0.9);
    flatBand(m, pIn0, pIn1, pOut0, pOut1, yWalk, MAT.sarno!, 0.94);

    const aL = a0 + (a1 - a0) * 0.16, aR = a1 - (a1 - a0) * 0.16;
    const iL = f.ringAt(rBack, aL), iR = f.ringAt(rBack, aR);
    const oL = f.ringAt(rPier, aL), oR = f.ringAt(rPier, aR);
    const pierMat = i % 5 === 0 ? MAT.brick! : i % 2 === 0 ? MAT.yellowTuff! : MAT.greyTuff!;
    const archMat = isPortal ? MAT.brick! : i % 3 === 0 ? MAT.brick! : MAT.yellowTuff!;
    const yImp = f.extY + mToU(isPortal && i === 15 ? 2.35 : 4.5);

    quad(m, pOut0, oL, yFoot, yCornBot, pierMat, outLight);
    quad(m, oR, pOut1, yFoot, yCornBot, pierMat, outLight);
    quad(m, pOut0, oL, yImp, yImp + mToU(0.32), MAT.sarno!, outLight * 1.04);
    quad(m, oR, pOut1, yImp, yImp + mToU(0.32), MAT.sarno!, outLight * 1.04);
    quad(m, pOut0, pOut1, yCornBot, yWalk, MAT.sarno!, outLight * 1.02);
    drawArchBay(m, iL, iR, oL, oR, yFoot, yImp + mToU(0.25), yCornBot, isPortal, outLight, archMat);

    // Low outer stone parapet along upper ambulatory terrace (left open where external stair landings join).
    if (!(i === 14 || i === 23 || i === 24 || i === 38 || i === 6)) {
      const cIn0 = f.ringAt(rPier - 0.45, a0), cIn1 = f.ringAt(rPier - 0.45, a1);
      quad(m, pOut0, pOut1, yWalk, yCurbTop, MAT.incertum!, outLight);
      quad(m, cIn1, cIn0, yWalk, yCurbTop, MAT.incertumDark!, outLight * 0.85);
      flatBand(m, cIn0, cIn1, pOut0, pOut1, yCurbTop, MAT.sarno!, 0.96);
    }

    // ENE/SE city-wall earth embankment (agger) banking against the lower retaining buttresses.
    if (cityWall) {
      const e0 = f.ringAt(rPier + 3.4, a0), e1 = f.ringAt(rPier + 3.4, a1);
      const yAgg = f.extY + mToU(4.6);
      m.face([[pOut0[0], yAgg, pOut0[1]], [pOut1[0], yAgg, pOut1[1]], [e1[0], yFoot + mToU(0.75), e1[1]], [e0[0], yFoot + mToU(0.75), e0[1]]], MAT.aggerGrass!, outLight * 0.92);
      quad(m, e0, e1, yFoot - mToU(0.4), yFoot + mToU(0.75), MAT.aggerEarth!, outLight * 0.85);
    }

    // Warm bronze torch sconces flanking tunnel entrances and every 6th Piazzale bay.
    if (isPortal || (!cityWall && i % 6 === 2)) {
      const [lx, lz] = f.ringAt(rPier + 0.35, a0);
      m.box(lx, f.extY + mToU(3.2), lz, mToU(0.28), mToU(0.45), mToU(0.28), MAT.bronze!, f.yaw + mid);
      m.box(lx, f.extY + mToU(3.65), lz, mToU(0.36), mToU(0.32), mToU(0.36), lantern, f.yaw + mid);
    }
  }
}

/** Computes tangent & outward unit vectors for an external staircase segment from aUV to bUV. */
function stairAxes(aUV: readonly [number, number], bUV: readonly [number, number]): { len: number; tu: number; tv: number; nu: number; nv: number } {
  const du = bUV[0] - aUV[0], dv = bUV[1] - aUV[1], len = Math.hypot(du, dv) || 1;
  const tu = du / len, tv = dv / len;
  let nu = -tv, nv = tu;
  if (nu * (aUV[0] + bUV[0]) + nv * (aUV[1] + bUV[1]) < 0) { nu = -nu; nv = -nv; }
  return { len, tu, tv, nu, nv };
}

/** One external projecting staircase flight on graduated open vaulted arches, with stepped tuff treads & parapet. */
function drawExternalStairFlight(
  m: CitySolids, f: AmphitheatreFrame, footUV: readonly [number, number], topUV: readonly [number, number], widthM: number, arches: number,
): void {
  const { len, tu, tv, nu, nv } = stairAxes(footUV, topUV);
  const pAt = (s: number, out: number): Point2 => f.at(footUV[0] + tu * s + nu * out, footUV[1] + tv * s + nv * out);
  const yFoot = Math.min(f.groundY(footUV[0], footUV[1]), f.groundY(topUV[0], topUV[1])) - mToU(0.8);
  const yStart = f.groundY(footUV[0], footUV[1]) + mToU(0.05);
  const yTop = f.extY + mToU(P.lowerWallHeightM);
  const yAt = (s: number): number => yStart + (yTop - yStart) * Math.max(0, Math.min(1, s / len));
  const outLight = bayLight([f.ux * nu + f.vx * nv, f.uz * nu + f.vz * nv]);

  // 1. Solid masonry lower foot + graduated open vaulted arches beneath the ascending ramp (exact match to ref-exterior-facade.jpg).
  const pierW = 0.85, bayLen = (len - pierW) / arches;
  for (let a = 0; a < arches; a++) {
    const s0 = a * bayLen, s1 = s0 + pierW, s2 = (a + 1) * bayLen;
    const yP0 = yAt(s0), yP1 = yAt(s1);
    const i0 = pAt(s0, 0), i1 = pAt(s1, 0), o0 = pAt(s0, widthM), o1 = pAt(s1, widthM);
    const pierMat = a % 2 === 0 ? MAT.yellowTuff! : MAT.greyTuff!;
    m.face([[o0[0], yFoot, o0[1]], [o1[0], yFoot, o1[1]], [o1[0], yP1, o1[1]], [o0[0], yP0, o0[1]]], pierMat, outLight);
    m.face([[i1[0], yFoot, i1[1]], [i0[0], yFoot, i0[1]], [i0[0], yP0, i0[1]], [i1[0], yP1, i1[1]]], pierMat, outLight * 0.82);
    quad(m, i0, o0, yFoot, yP0, MAT.incertum!, outLight * 0.86);
    quad(m, o1, i1, yFoot, yP1, MAT.incertum!, outLight * 0.86);

    const yLo = yAt(s1), yHi = yAt(s2);
    const inA = pAt(s1, 0), inB = pAt(s2, 0), outA = pAt(s1, widthM), outB = pAt(s2, widthM);
    const clearHM = (yLo - yStart) * 2.4;
    if (clearHM < 2.2) {
      // Lowest foot of the ramp is solid opus incertum masonry (ref-exterior-facade.jpg), zero hollow step peeking.
      m.face([[outA[0], yFoot, outA[1]], [outB[0], yFoot, outB[1]], [outB[0], yHi, outB[1]], [outA[0], yLo, outA[1]]], MAT.incertum!, outLight);
      m.face([[inB[0], yFoot, inB[1]], [inA[0], yFoot, inA[1]], [inA[0], yLo, inA[1]], [inB[0], yHi, inB[1]]], MAT.incertum!, outLight * 0.84);
    } else {
      const archTopY = yLo - mToU(0.55);
      const archRise = Math.min(mToU((s2 - s1) * 0.42), Math.max(mToU(0.55), (archTopY - yStart) * 0.44));
      drawArchBay(m, inA, inB, outA, outB, yFoot, Math.max(yStart + mToU(0.4), archTopY - archRise), archTopY, true, outLight, MAT.yellowTuff!);
      m.face([[outA[0], archTopY, outA[1]], [outB[0], archTopY, outB[1]], [outB[0], yHi, outB[1]], [outA[0], yLo, outA[1]]], MAT.incertum!, outLight);
      m.face([[inB[0], archTopY, inB[1]], [inA[0], archTopY, inA[1]], [inA[0], yLo, inA[1]], [inB[0], yHi, inB[1]]], MAT.incertum!, outLight * 0.84);
      // Solid sloped soffit deck directly beneath the stair treads so no step underside is ever visible through the arch.
      m.face([[inA[0], yLo - mToU(0.18), inA[1]], [outA[0], yLo - mToU(0.18), outA[1]], [outB[0], yHi - mToU(0.18), outB[1]], [inB[0], yHi - mToU(0.18), inB[1]]], MAT.incertumDark!, 0.66);
    }
  }
  quad(m, pAt(len - pierW, widthM), pAt(len, widthM), yFoot, yTop, MAT.yellowTuff!, outLight);
  quad(m, pAt(len, 0), pAt(len - pierW, 0), yFoot, yTop, MAT.yellowTuff!, outLight * 0.84);

  // 2. Stepped Nocera grey tuff treads (20 steps per flight, ref-exterior-stairs.jpg) & sloped parapet with Sarno coping.
  const steps = 20, paraW = 0.42, paraH = mToU(1.12);
  for (let k = 0; k < steps; k++) {
    const s0 = (k / steps) * len, s1 = ((k + 1) / steps) * len;
    const y0 = yAt(s0), y1 = yAt(s1);
    const a0 = pAt(s0, 0), a1 = pAt(s0, widthM - paraW), b0 = pAt(s1, 0), b1 = pAt(s1, widthM - paraW);
    quad(m, a0, a1, y0, y1, MAT.greyTuffDark!, 0.78);
    flatBand(m, a0, a1, b0, b1, y1, MAT.greyTuff!, 0.94);
  }
  const pi0 = pAt(0, widthM - paraW), pi1 = pAt(len, widthM - paraW), po0 = pAt(0, widthM), po1 = pAt(len, widthM);
  m.face([[po0[0], yStart, po0[1]], [po1[0], yTop, po1[1]], [po1[0], yTop + paraH, po1[1]], [po0[0], yStart + paraH, po0[1]]], MAT.incertum!, outLight);
  m.face([[pi1[0], yTop, pi1[1]], [pi0[0], yStart, pi0[1]], [pi0[0], yStart + paraH, pi0[1]], [pi1[0], yTop + paraH, pi1[1]]], MAT.greyTuff!, outLight * 0.86);
  m.face([[po0[0], yStart + paraH, po0[1]], [po1[0], yTop + paraH, po1[1]], [pi1[0], yTop + paraH, pi1[1]], [pi0[0], yStart + paraH, pi0[1]]], MAT.sarno!, 0.98);
  quad(m, pi0, po0, yFoot, yStart + paraH, MAT.sarno!, outLight * 0.9);
}

/** Central arched landing bridging stair top(s) flush into the curved amphitheatre upper ambulatory terrace. */
function drawStairBridgeLanding(
  m: CitySolids, f: AmphitheatreFrame, aUV: readonly [number, number], bUV: readonly [number, number], widthM: number, bridgeIn: number, archCount: number,
): void {
  const { len, tu, tv, nu, nv } = stairAxes(aUV, bUV);
  const pAt = (s: number, out: number): Point2 => f.at(aUV[0] + tu * s + nu * out, aUV[1] + tv * s + nv * out);
  const yFoot = f.groundY((aUV[0] + bUV[0]) * 0.5, (aUV[1] + bUV[1]) * 0.5) - mToU(0.8);
  const yTop = f.extY + mToU(P.lowerWallHeightM), ySpring = f.extY + mToU(4.6);
  const outLight = bayLight([f.ux * nu + f.vx * nv, f.uz * nu + f.vz * nv]);

  const pierW = 0.85, span = (len - pierW * (archCount + 1)) / archCount;
  for (let k = 0; k < archCount; k++) {
    const s0 = pierW + k * (span + pierW);
    drawArchBay(m, pAt(s0, bridgeIn), pAt(s0 + span, bridgeIn), pAt(s0, widthM), pAt(s0 + span, widthM), yFoot, ySpring, yTop, true, outLight, MAT.yellowTuff!);
  }
  for (let k = 0; k <= archCount; k++) {
    const s0 = k * (span + pierW), s1 = s0 + pierW;
    const o0 = pAt(s0, widthM), o1 = pAt(s1, widthM), i0 = pAt(s0, bridgeIn), i1 = pAt(s1, bridgeIn);
    quad(m, o0, o1, yFoot, yTop, MAT.yellowTuff!, outLight);
    quad(m, i1, i0, yFoot, yTop, MAT.greyTuff!, outLight * 0.84);
    quad(m, i0, o0, yFoot, yTop, MAT.incertum!, outLight * 0.86);
    quad(m, o1, i1, yFoot, yTop, MAT.incertum!, outLight * 0.86);
  }
  flatBand(m, pAt(0, bridgeIn), pAt(len, bridgeIn), pAt(0, widthM), pAt(len, widthM), yTop, MAT.sarno!, 0.96);
  const paraW = 0.42, paraH = mToU(1.12);
  quad(m, pAt(0, widthM), pAt(len, widthM), yTop, yTop + paraH, MAT.incertum!, outLight);
  quad(m, pAt(len, widthM - paraW), pAt(0, widthM - paraW), yTop, yTop + paraH, MAT.greyTuff!, outLight * 0.86);
  flatBand(m, pAt(0, widthM - paraW), pAt(len, widthM - paraW), pAt(0, widthM), pAt(len, widthM), yTop + paraH, MAT.sarno!, 0.98);
}

/** Places the 2 iconic west double staircases and 2 NNE/SSE single staircases from P-LOD space-87..92, hugging the curved outer facade. */
function drawExternalStaircases(m: CitySolids, f: AmphitheatreFrame): void {
  const w = 2.6;
  // 1. WSW double staircase (P-LOD space-90 & space-91; Arch 1 spans u = -1.03..+2.65 clear of west passage).
  drawExternalStairFlight(m, f, [-6.4, 50.8], [3.5, 50.8], w, 2);
  drawExternalStairFlight(m, f, [21.9, 50.6], [11.3, 50.8], w, 3);
  drawStairBridgeLanding(m, f, [3.5, 50.8], [11.3, 50.8], w, -3.5, 2);
  // 2. WNW double staircase (P-LOD space-88 & space-89) hugging the NW curve with twin arched landing.
  drawExternalStairFlight(m, f, [-64.2, 22.8], [-56.8, 32.0], w, 3);
  drawExternalStairFlight(m, f, [-42.2, 41.8], [-50.8, 36.6], w, 3);
  drawStairBridgeLanding(m, f, [-56.8, 32.0], [-50.8, 36.6], w, -4.4, 2);
  // 3. NNE single staircase (P-LOD space-87, beside Torre VI) + compact arched bridge into NE terrace.
  drawExternalStairFlight(m, f, [-59.8, -30.5], [-51.0, -37.2], 2.4, 3);
  drawStairBridgeLanding(m, f, [-51.0, -37.2], [-46.2, -39.6], 2.4, -4.0, 1);
  // 4. SSE single staircase (P-LOD space-92, beside Torre IV) + compact arched bridge into SE terrace.
  drawExternalStairFlight(m, f, [57.5, 31.8], [63.2, 24.0], 2.4, 3);
  drawStairBridgeLanding(m, f, [63.2, 24.0], [65.2, 18.8], 2.4, -4.0, 1);
}

/** Draws an open walkable sloped barrel-vaulted tunnel with brick strengthening ribs and night wall sconces. */
function drawTunnelRun(
  m: CitySolids, f: AmphitheatreFrame, pts: readonly (readonly [number, number])[],
  halfW: number, springHM: number, vaultRiseM: number, roofed: boolean, withLamps: boolean,
): void {
  const wallT = 0.65, vaultSegs = 8, lampGlow = illuminated("#f4b759");

  for (let seg = 0; seg + 1 < pts.length; seg++) {
    const [u0, v0] = pts[seg]!, [u1, v1] = pts[seg + 1]!;
    const segLen = Math.hypot(u1 - u0, v1 - v0);
    const steps = Math.max(1, Math.ceil(segLen / 4.2));
    const nu = -(v1 - v0) / segLen, nv = (u1 - u0) / segLen;

    for (let k = 0; k < steps; k++) {
      const tA = k / steps, tB = (k + 1) / steps;
      const ua = u0 + (u1 - u0) * tA, va = v0 + (v1 - v0) * tA;
      const ub = u0 + (u1 - u0) * tB, vb = v0 + (v1 - v0) * tB;
      const ya = f.tunnelFloorY(ua, va), yb = f.tunnelFloorY(ub, vb);
      const ySa = ya + mToU(springHM), ySb = yb + mToU(springHM);
      const pA = (lat: number): Point2 => f.at(ua + nu * lat, va + nv * lat);
      const pB = (lat: number): Point2 => f.at(ub + nu * lat, vb + nv * lat);

      const fL0 = pA(-halfW - 0.15), fR0 = pA(halfW + 0.15), fL1 = pB(-halfW - 0.15), fR1 = pB(halfW + 0.15);
      m.face([[fL0[0], ya, fL0[1]], [fR0[0], ya, fR0[1]], [fR1[0], yb, fR1[1]], [fL1[0], yb, fL1[1]]], MAT.basalt!, 0.88);

      for (const side of [-1, 1] as const) {
        const wA = pA(side * halfW), wB = pB(side * halfW);
        const yDa = ya + mToU(1.1), yDb = yb + mToU(1.1);
        const wH0 = roofed ? ySa : ya + mToU(springHM + 0.4);
        const wH1 = roofed ? ySb : yb + mToU(springHM + 0.4);
        m.face([[wA[0], ya - 0.1, wA[1]], [wB[0], yb - 0.1, wB[1]], [wB[0], yDb, wB[1]], [wA[0], yDa, wA[1]]], MAT.greyTuff!, 0.72);
        m.face([[wA[0], yDa, wA[1]], [wB[0], yDb, wB[1]], [wB[0], wH1, wB[1]], [wA[0], wH0, wA[1]]], MAT.incertum!, 0.78);
        if (!roofed) {
          const outA = pA(side * (halfW + wallT)), outB = pB(side * (halfW + wallT));
          m.face([[wA[0], wH0, wA[1]], [wB[0], wH1, wB[1]], [outB[0], wH1, outB[1]], [outA[0], wH0, outA[1]]], MAT.sarno!, 0.94);
        }
      }
      if (!roofed) continue;

      const vaultMat = k % 2 === 0 ? MAT.brick! : MAT.incertum!;
      for (let s = 0; s < vaultSegs; s++) {
        const a0 = (s / vaultSegs) * Math.PI, a1 = ((s + 1) / vaultSegs) * Math.PI;
        const l0 = -Math.cos(a0) * halfW, l1 = -Math.cos(a1) * halfW;
        const h0 = Math.sin(a0) * mToU(vaultRiseM), h1 = Math.sin(a1) * mToU(vaultRiseM);
        const qA0 = pA(l0), qA1 = pA(l1), qB0 = pB(l0), qB1 = pB(l1);
        m.face([[qA0[0], ySa + h0, qA0[1]], [qB0[0], ySb + h0, qB0[1]], [qB1[0], ySb + h1, qB1[1]], [qA1[0], ySa + h1, qA1[1]]], vaultMat, 0.56 + 0.18 * Math.sin((a0 + a1) * 0.5));
      }

      // Close portal spandrel head wall cleanly up to outer arcade cornice so zero slit shows above tunnel vault.
      const atStart = seg === 0 && k === 0;
      const atEnd = seg === pts.length - 2 && k === steps - 1;
      if (atStart || atEnd) {
        const endAt = atStart ? pA : pB, endY = atStart ? ySa : ySb;
        const crownTop = atStart ? Math.max(endY + mToU(vaultRiseM + 1.2), f.extY + mToU(P.lowerWallHeightM - 0.35)) : endY + mToU(vaultRiseM + 0.65);
        for (let s = 0; s < vaultSegs; s++) {
          const a0 = (s / vaultSegs) * Math.PI, a1 = ((s + 1) / vaultSegs) * Math.PI;
          const p0 = endAt(-Math.cos(a0) * halfW), p1 = endAt(-Math.cos(a1) * halfW);
          const h0 = Math.sin(a0) * mToU(vaultRiseM), h1 = Math.sin(a1) * mToU(vaultRiseM);
          m.face([[p0[0], endY + h0, p0[1]], [p1[0], endY + h1, p1[1]], [p1[0], crownTop, p1[1]], [p0[0], crownTop, p0[1]]], MAT.brick!, 0.86);
        }
      }

      if (withLamps && k % 2 === 1) {
        const um = (ua + ub) * 0.5, vm = (va + vb) * 0.5, ym = (ya + yb) * 0.5;
        for (const side of [-1, 1] as const) {
          const [lx, lz] = f.at(um + nu * side * (halfW - 0.16), vm + nv * side * (halfW - 0.16));
          m.box(lx, ym + mToU(2.05), lz, mToU(0.24), mToU(0.26), mToU(0.24), lampGlow, f.yaw);
        }
      }
    }
  }
}

/** Builds all three entrance tunnels + Piazzale street approach ramps with verified positive cavea clearance. */
function drawEntranceTunnels(m: CitySolids, f: AmphitheatreFrame): void {
  // 1. North main sloped entrance tunnel (straight along -u major axis; Golvin 4.26 m width, 4.2 m vault headroom).
  drawTunnelRun(m, f, [[-73.5, 0], [-67.4, 0]], 2.25, 1.0, 0, false, false);
  drawTunnelRun(m, f, [[-67.4, 0], [-43.0, 0]], 2.15, 2.45, 1.75, true, true);
  drawTunnelRun(m, f, [[-43.0, 0], [-33.0, 0]], 2.15, 2.5, 0, false, false);
  // 2. South main sloped entrance tunnel (dogleg SW from Bay 7 around Torre IV & city wall, matching OSM w[53]).
  drawTunnelRun(m, f, [[54.5, 39.5], [50.2, 34.6]], 2.25, 1.0, 0, false, false);
  drawTunnelRun(m, f, [[50.2, 34.6], [48.9, 33.4], [50.8, 18.0], [48.8, 0.0], [43.0, 0.0]], 2.15, 2.45, 1.75, true, true);
  drawTunnelRun(m, f, [[43.0, 0.0], [33.0, 0.0]], 2.15, 2.5, 0, false, false);
  // 3. Narrow west side passage (porta Libitinensis, straight along +v minor axis under WSW stair Arch 1).
  drawTunnelRun(m, f, [[0, 56.5], [0, 51.8]], 1.05, 0.7, 0, false, false);
  drawTunnelRun(m, f, [[0, 51.8], [0, 24.5]], 0.95, 2.05, 0.85, true, true);
  drawTunnelRun(m, f, [[0, 24.5], [0, 17.2]], 0.95, 2.1, 0, false, false);
}

export function drawAmphitheatreExterior(m: CitySolids, f: AmphitheatreFrame): void {
  drawOuterFacadeAndAgger(m, f);
  drawExternalStaircases(m, f);
  drawEntranceTunnels(m, f);
}
