// Exterior architecture and vaulted entrance tunnels of the Amphitheatre of Pompeii (II.6.1, AD 79):
// - 60-bay lower retaining wall with deep 3D semicircular blind arches in opus incertum, tuff & brick;
// - NE/SE city-wall earth embankment (agger) & buttressing arches between Torre VI, V and IV;
// - Iconic west twin double projecting staircases + NNE/SSE single staircases aligned directly to P-LOD space-87..92;
// - Grounded walkable barrel-vaulted North straight tunnel, South dogleg tunnel, and West narrow passage.
import { illuminated, type CitySolids, type Material } from "../../../shared/layout/index.ts";
import {
  AMPHITHEATRE_LANDINGS, AMPHITHEATRE_PLAN as P, AMPHITHEATRE_STAIRS, AMPH_MAT as MAT,
  OPEN_LANDING_BAYS, bayAngles, bayLight, isCityWallBay, mToU, stairAxes,
  type AmphitheatreFrame, type StairFlightSpec, type StairLandingSpec,
} from "./pompeii-amphitheatre-plan.ts";
import type { Point2 } from "./street-path-types.ts";

const quad = (m: CitySolids, a: Point2, b: Point2, y0: number, y1: number, mat: Material, light: number): void =>
  m.face([[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], mat, light);
const flatBand = (m: CitySolids, in0: Point2, in1: Point2, out0: Point2, out1: Point2, y: number, mat: Material, light: number): void =>
  m.face([[out0[0], y, out0[1]], [out1[0], y, out1[1]], [in1[0], y, in1[1]], [in0[0], y, in0[1]]], mat, light);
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
    if (yTop > Math.max(rim0, rim1) + 0.01) m.face([[o0[0], rim0, o0[1]], [o1[0], rim1, o1[1]], [o1[0], yTop, o1[1]], [o0[0], yTop, o0[1]]], MAT.incertum!, outLight);
    if (open && yTop > Math.max(y0, y1) + 0.01) m.face([[i1[0], y1, i1[1]], [i0[0], y0, i0[1]], [i0[0], yTop, i0[1]], [i1[0], yTop, i1[1]]], MAT.incertum!, outLight * 0.85);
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
    const gLocal = Math.min(f.groundY((P.outerMajorM / 2) * Math.cos(a0), (P.outerMinorM / 2) * Math.sin(a0)), f.groundY((P.outerMajorM / 2) * Math.cos(a1), (P.outerMinorM / 2) * Math.sin(a1)));
    const yFoot = gLocal - mToU(0.9);
    flatBand(m, pIn0, pIn1, pOut0, pOut1, yWalk, MAT.sarno!, 0.94);

    const aL = a0 + (a1 - a0) * 0.16, aR = a1 - (a1 - a0) * 0.16;
    const iL = f.ringAt(rBack, aL), iR = f.ringAt(rBack, aR);
    const oL = f.ringAt(rPier, aL), oR = f.ringAt(rPier, aR);
    const pierMat = i % 5 === 0 ? MAT.brick! : i % 2 === 0 ? MAT.brownTuff! : MAT.greyTuff!;
    const archMat = isPortal ? MAT.brick! : i % 3 === 0 ? MAT.brick! : MAT.brownTuff!;
    const yImp = f.extY + mToU(isPortal && i === 15 ? 2.35 : 4.5);

    quad(m, pOut0, oL, yFoot, yCornBot, pierMat, outLight);
    quad(m, oR, pOut1, yFoot, yCornBot, pierMat, outLight);
    quad(m, pOut0, oL, yImp, yImp + mToU(0.32), MAT.sarno!, outLight * 1.04);
    quad(m, oR, pOut1, yImp, yImp + mToU(0.32), MAT.sarno!, outLight * 1.04);
    quad(m, pOut0, pOut1, yCornBot, yWalk, MAT.sarno!, outLight * 1.02);
    drawArchBay(m, iL, iR, oL, oR, yFoot, yImp + mToU(0.25), yCornBot, isPortal, outLight, archMat);

    // Low outer stone parapet along upper ambulatory terrace (open at all 4 stair landing bays: 4, 14, 23, 24, 38).
    if (!OPEN_LANDING_BAYS.has(i)) {
      const cIn0 = f.ringAt(rPier - 0.45, a0), cIn1 = f.ringAt(rPier - 0.45, a1);
      quad(m, pOut0, pOut1, yWalk, yCurbTop - mToU(0.14), MAT.incertum!, outLight);
      quad(m, pOut0, pOut1, yCurbTop - mToU(0.14), yCurbTop, MAT.sarno!, outLight);
      quad(m, cIn1, cIn0, yWalk, yCurbTop, MAT.incertumDark!, outLight * 0.85);
      flatBand(m, cIn0, cIn1, pOut0, pOut1, yCurbTop, MAT.sarno!, 0.96);
    }

    if (cityWall) {
      const e0 = f.ringAt(rPier + 3.4, a0), e1 = f.ringAt(rPier + 3.4, a1);
      const yAgg = f.extY + mToU(4.6);
      m.face([[pOut0[0], yAgg, pOut0[1]], [pOut1[0], yAgg, pOut1[1]], [e1[0], yFoot + mToU(0.75), e1[1]], [e0[0], yFoot + mToU(0.75), e0[1]]], MAT.aggerGrass!, outLight * 0.92);
      quad(m, e0, e1, yFoot - mToU(0.4), yFoot + mToU(0.75), MAT.aggerEarth!, outLight * 0.85);
    }

    if (isPortal || (!cityWall && i % 6 === 2)) {
      const [lx, lz] = f.ringAt(rPier + 0.35, a0);
      m.box(lx, f.extY + mToU(3.2), lz, mToU(0.28), mToU(0.45), mToU(0.28), MAT.bronze!, f.yaw + mid);
      m.box(lx, f.extY + mToU(3.65), lz, mToU(0.36), mToU(0.32), mToU(0.36), lantern, f.yaw + mid);
    }
  }
}

/** One external projecting staircase flight on graduated open vaulted arches, matching P-LOD space-87..92. */
function drawExternalStairFlight(m: CitySolids, f: AmphitheatreFrame, spec: StairFlightSpec): void {
  const { footUV, topUV, widthM, arches, archSplit } = spec;
  const { len, tu, tv, nu, nv } = stairAxes(footUV, topUV);
  const pAt = (s: number, out: number): Point2 => f.at(footUV[0] + tu * s + nu * out, footUV[1] + tv * s + nv * out);
  const yFoot = Math.min(f.groundY(footUV[0], footUV[1]), f.groundY(topUV[0], topUV[1])) - mToU(0.8);
  const yStart = f.groundY(footUV[0], footUV[1]) + mToU(0.06);
  const yTop = f.extY + mToU(P.lowerWallHeightM);
  const yAt = (s: number): number => yStart + (yTop - yStart) * Math.max(0, Math.min(1, s / len));
  const outLight = bayLight([f.ux * nu + f.vx * nv, f.uz * nu + f.vz * nv]);

  // Build bay edges along [0, len - pierW], honoring custom archSplit on space-90 to keep West passage u=0 wide open.
  const pierW = 0.8;
  const spanTotal = len - pierW;
  const bayStarts: number[] = [];
  if (arches === 2 && archSplit !== undefined) {
    bayStarts.push(0, spanTotal * archSplit, spanTotal);
  } else {
    for (let a = 0; a <= arches; a++) bayStarts.push((a / arches) * spanTotal);
  }

  for (let a = 0; a < arches; a++) {
    const s0 = bayStarts[a]!, s1 = s0 + pierW, s2 = bayStarts[a + 1]!;
    const yP0 = yAt(s0), yP1 = yAt(s1);
    const i0 = pAt(s0, 0), i1 = pAt(s1, 0), o0 = pAt(s0, widthM), o1 = pAt(s1, widthM);
    const pierMat = a % 2 === 0 ? MAT.brownTuff! : MAT.greyTuff!;
    m.face([[o0[0], yFoot, o0[1]], [o1[0], yFoot, o1[1]], [o1[0], yP1, o1[1]], [o0[0], yP0, o0[1]]], pierMat, outLight);
    m.face([[i1[0], yFoot, i1[1]], [i0[0], yFoot, i0[1]], [i0[0], yP0, i0[1]], [i1[0], yP1, i1[1]]], pierMat, outLight * 0.82);
    quad(m, i0, o0, yFoot, yP0, MAT.incertum!, outLight * 0.86);
    quad(m, o1, i1, yFoot, yP1, MAT.incertum!, outLight * 0.86);

    const yLo = yAt(s1), yHi = yAt(s2);
    const inA = pAt(s1, 0), inB = pAt(s2, 0), outA = pAt(s1, widthM), outB = pAt(s2, widthM);
    const clearHM = (yLo - yStart) * 2.4;
    if (clearHM < 2.2) {
      m.face([[outA[0], yFoot, outA[1]], [outB[0], yFoot, outB[1]], [outB[0], yHi, outB[1]], [outA[0], yLo, outA[1]]], MAT.incertum!, outLight);
      m.face([[inB[0], yFoot, inB[1]], [inA[0], yFoot, inA[1]], [inA[0], yLo, inA[1]], [inB[0], yHi, inB[1]]], MAT.incertum!, outLight * 0.84);
    } else {
      const archTopY = yLo - mToU(0.5);
      const archRise = Math.min(mToU((s2 - s1) * 0.42), Math.max(mToU(0.55), (archTopY - yStart) * 0.44));
      drawArchBay(m, inA, inB, outA, outB, yFoot, Math.max(yStart + mToU(0.4), archTopY - archRise), archTopY, true, outLight, MAT.brownTuff!);
      m.face([[outA[0], archTopY, outA[1]], [outB[0], archTopY, outB[1]], [outB[0], yHi, outB[1]], [outA[0], yLo, outA[1]]], MAT.incertum!, outLight);
      m.face([[inB[0], archTopY, inB[1]], [inA[0], archTopY, inA[1]], [inA[0], yLo, inA[1]], [inB[0], yHi, inB[1]]], MAT.incertum!, outLight * 0.84);
      m.face([[inA[0], yLo - mToU(0.18), inA[1]], [outA[0], yLo - mToU(0.18), outA[1]], [outB[0], yHi - mToU(0.18), outB[1]], [inB[0], yHi - mToU(0.18), inB[1]]], MAT.incertumDark!, 0.66);
    }
  }
  // Top abutment pier offset 0.03 m short of len so adjacent landing pier never Z-fights.
  const t0 = len - pierW, t1 = len - 0.03;
  quad(m, pAt(t0, widthM), pAt(t1, widthM), yFoot, yTop, MAT.brownTuff!, outLight);
  quad(m, pAt(t1, 0), pAt(t0, 0), yFoot, yTop, MAT.brownTuff!, outLight * 0.84);
  quad(m, pAt(t0, 0), pAt(t0, widthM), yFoot, yTop, MAT.incertum!, outLight * 0.86);

  // 20 stepped Nocera grey-tuff treads + outer sloped parapet with Sarno coping.
  const steps = 20, paraW = 0.36, paraH = mToU(1.1);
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

/** Open vaulted arch bridge landing joining stair top(s) smoothly onto the curved upper terrace. */
function drawStairBridgeLanding(m: CitySolids, f: AmphitheatreFrame, spec: StairLandingSpec): void {
  const { aUV, bUV, widthM, bridgeIn, arches } = spec;
  const { len, tu, tv, nu, nv } = stairAxes(aUV, bUV);
  const pAt = (s: number, out: number): Point2 => f.at(aUV[0] + tu * s + nu * out, aUV[1] + tv * s + nv * out);
  const yFoot = f.groundY((aUV[0] + bUV[0]) * 0.5, (aUV[1] + bUV[1]) * 0.5) - mToU(0.8);
  const yTop = f.extY + mToU(P.lowerWallHeightM), ySpring = f.extY + mToU(4.6);
  const outLight = bayLight([f.ux * nu + f.vx * nv, f.uz * nu + f.vz * nv]);

  // Outer arched facade spanning the landing strip (out = 0 .. widthM) with crisp piers.
  const pierW = 0.8, span = (len - pierW * (arches + 1)) / arches;
  for (let k = 0; k < arches; k++) {
    const s0 = pierW + k * (span + pierW);
    drawArchBay(m, pAt(s0, 0), pAt(s0 + span, 0), pAt(s0, widthM), pAt(s0 + span, widthM), yFoot, ySpring, yTop, true, outLight, MAT.brownTuff!);
  }
  for (let k = 0; k <= arches; k++) {
    const s0 = k * (span + pierW), s1 = s0 + pierW;
    const o0 = pAt(s0, widthM), o1 = pAt(s1, widthM), i0 = pAt(s0, 0), i1 = pAt(s1, 0);
    quad(m, o0, o1, yFoot, yTop, MAT.brownTuff!, outLight);
    quad(m, i1, i0, yFoot, yTop, MAT.greyTuff!, outLight * 0.84);
    quad(m, i0, o0, yFoot, yTop, MAT.incertum!, outLight * 0.86);
    quad(m, o1, i1, yFoot, yTop, MAT.incertum!, outLight * 0.86);
  }

  // Open transverse bridge vault spanning inward from the landing (out = 0) into the open outer-terrace bay (out = bridgeIn).
  if (bridgeIn < -0.5) {
    const deckThick = mToU(0.65);
    const ySoffit = yTop - deckThick;
    // Open arched side spandrels connecting out=0 to out=bridgeIn so the walkway bridges cleanly on an open arch.
    drawArchBay(m, pAt(0.55, 0), pAt(0.55, bridgeIn), pAt(0.04, 0), pAt(0.04, bridgeIn), yFoot, ySpring, yTop, true, outLight * 0.9, MAT.yellowTuff!);
    drawArchBay(m, pAt(len - 0.55, bridgeIn), pAt(len - 0.55, 0), pAt(len - 0.04, bridgeIn), pAt(len - 0.04, 0), yFoot, ySpring, yTop, true, outLight * 0.9, MAT.yellowTuff!);
    // Underside soffit slab bridging cleanly under the Sarno walking deck.
    flatBand(m, pAt(0, bridgeIn), pAt(len, bridgeIn), pAt(0, 0), pAt(len, 0), ySoffit, MAT.incertumDark!, 0.65);
    // Low side parapets guiding walkers across the bridge into the open terrace bay.
    const paraH = mToU(1.0);
    const inner = bridgeIn + (bridgeIn > -3 ? 1.2 : 0.4); // a short bridge leaves the terrace free to walk past
    for (const edgeS of [0.04, len - 0.36]) {
      const a0 = pAt(edgeS, inner), a1 = pAt(edgeS, 0);
      const b0 = pAt(edgeS + 0.32, inner), b1 = pAt(edgeS + 0.32, 0);
      quad(m, a0, a1, yTop, yTop + paraH, MAT.incertum!, outLight * 0.9);
      quad(m, b1, b0, yTop, yTop + paraH, MAT.greyTuff!, outLight * 0.84);
      flatBand(m, a0, a1, b0, b1, yTop + paraH, MAT.sarno!, 0.96);
    }
  }

  // Continuous pale Sarno walking deck + outer stone parapet with coping.
  flatBand(m, pAt(0, bridgeIn), pAt(len, bridgeIn), pAt(0, widthM), pAt(len, widthM), yTop, MAT.sarno!, 0.96);
  const paraW = 0.36, paraH = mToU(1.1);
  quad(m, pAt(0, widthM), pAt(len, widthM), yTop, yTop + paraH, MAT.incertum!, outLight);
  quad(m, pAt(len, widthM - paraW), pAt(0, widthM - paraW), yTop, yTop + paraH, MAT.greyTuff!, outLight * 0.86);
  flatBand(m, pAt(0, widthM - paraW), pAt(len, widthM - paraW), pAt(0, widthM), pAt(len, widthM), yTop + paraH, MAT.sarno!, 0.98);
}

function drawExternalStaircases(m: CitySolids, f: AmphitheatreFrame): void {
  for (const st of AMPHITHEATRE_STAIRS) drawExternalStairFlight(m, f, st);
  for (const ld of AMPHITHEATRE_LANDINGS) drawStairBridgeLanding(m, f, ld);
  // Solid vertical corner wedge piers sealing the outer-face miter gap where curved flights meet landings.
  const yTop = f.extY + mToU(P.lowerWallHeightM), yPara = yTop + mToU(1.1);
  for (const st of AMPHITHEATRE_STAIRS) {
    for (const ld of AMPHITHEATRE_LANDINGS) {
      const atA = Math.hypot(st.topUV[0] - ld.aUV[0], st.topUV[1] - ld.aUV[1]) < 0.05;
      const atB = Math.hypot(st.topUV[0] - ld.bUV[0], st.topUV[1] - ld.bUV[1]) < 0.05;
      if (!atA && !atB) continue;
      const sa = stairAxes(st.footUV, st.topUV), la = stairAxes(ld.aUV, ld.bUV);
      const outPt = (ax: { nu: number; nv: number }, d: number): Point2 => f.at(st.topUV[0] + ax.nu * d, st.topUV[1] + ax.nv * d);
      const pSt = outPt(sa, st.widthM), pLd = outPt(la, ld.widthM);
      if (Math.hypot(pSt[0] - pLd[0], pSt[1] - pLd[1]) < 0.02) continue;
      const [p0, p1] = atA ? [pSt, pLd] : [pLd, pSt];
      const [p0I, p1I] = atA ? [outPt(sa, st.widthM - 0.36), outPt(la, ld.widthM - 0.36)] : [outPt(la, ld.widthM - 0.36), outPt(sa, st.widthM - 0.36)];
      const pIn = f.at(st.topUV[0], st.topUV[1]), yFoot = f.groundY(st.topUV[0], st.topUV[1]) - mToU(0.8);
      const light = bayLight([f.ux * la.nu + f.vx * la.nv, f.uz * la.nu + f.vz * la.nv]);
      quad(m, p0, p1, yFoot, yTop, MAT.brownTuff!, light);
      quad(m, p0, p1, yTop, yPara, MAT.incertum!, light);
      quad(m, p1I, p0I, yTop, yPara, MAT.greyTuff!, light * 0.86);
      m.face([[pIn[0], yTop, pIn[1]], [p0[0], yTop, p0[1]], [p1[0], yTop, p1[1]]], MAT.sarno!, 0.96);
      m.face([[p0[0], yPara, p0[1]], [p1[0], yPara, p1[1]], [p1I[0], yPara, p1I[1]], [p0I[0], yPara, p0I[1]]], MAT.sarno!, 0.98);
    }
  }
}

/** Emits a brick arch ring + masonry spandrel bulkhead over a tunnel vault cross-section. */
function drawVaultHeadwall(
  m: CitySolids, ptAt: (lat: number) => Point2, halfW: number, ySpring: number, vaultRiseM: number,
  yTop: number, wallMat: Material, flip: boolean,
): void {
  const segs = 8;
  for (let s = 0; s < segs; s++) {
    const a0 = (s / segs) * Math.PI, a1 = ((s + 1) / segs) * Math.PI;
    const p0 = ptAt(-Math.cos(a0) * halfW), p1 = ptAt(-Math.cos(a1) * halfW);
    const y0 = ySpring + Math.sin(a0) * mToU(vaultRiseM), y1 = ySpring + Math.sin(a1) * mToU(vaultRiseM);
    const r0 = Math.min(yTop, y0 + mToU(0.35)), r1 = Math.min(yTop, y1 + mToU(0.35));
    const [q0, q1, qa, qb, ra, rb] = flip ? [p1, p0, y1, y0, r1, r0] : [p0, p1, y0, y1, r0, r1];
    m.face([[q0[0], qa, q0[1]], [q1[0], qb, q1[1]], [q1[0], rb, q1[1]], [q0[0], ra, q0[1]]], MAT.brick!, 0.87);
    if (yTop > Math.max(ra, rb) + 0.01) {
      m.face([[q0[0], ra, q0[1]], [q1[0], rb, q1[1]], [q1[0], yTop, q1[1]], [q0[0], yTop, q0[1]]], wallMat, flip ? 0.78 : 0.86);
    }
  }
}

interface TunnelRunOpts {
  readonly halfW: number;
  readonly springHM: number;
  readonly vaultRiseM: number;
  readonly roofed: boolean;
  readonly withLamps: boolean;
  readonly floorOnly?: boolean;
  readonly streetEntryApron?: boolean;
  readonly innerHeadwallTopM?: number;
  readonly outerBulkheadTopM?: number;
}

/** Draws a grounded walkable sloped tunnel with watertight mitered corners, outer bulkhead & barrel vault. */
function drawTunnelRun(
  m: CitySolids, f: AmphitheatreFrame, pts: readonly (readonly [number, number])[], opts: TunnelRunOpts,
): void {
  const { halfW, springHM, vaultRiseM, roofed, withLamps, floorOnly, streetEntryApron, innerHeadwallTopM, outerBulkheadTopM } = opts;
  const wallT = 0.65, vaultSegs = 8, lampGlow = illuminated("#f4b759");
  const segN: [number, number][] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const du = pts[i + 1]![0] - pts[i]![0], dv = pts[i + 1]![1] - pts[i]![1], l = Math.hypot(du, dv) || 1;
    segN.push([-dv / l, du / l]);
  }
  const miters: [number, number][] = pts.map((_, i) => {
    if (i === 0) return segN[0]!;
    if (i === pts.length - 1) return segN.at(-1)!;
    const [n0u, n0v] = segN[i - 1]!, [n1u, n1v] = segN[i]!;
    const denom = Math.max(0.55, 1 + n0u * n1u + n0v * n1v);
    return [(n0u + n1u) / denom, (n0v + n1v) / denom];
  });

  for (let seg = 0; seg + 1 < pts.length; seg++) {
    const [u0, v0] = pts[seg]!, [u1, v1] = pts[seg + 1]!;
    const segLen = Math.hypot(u1 - u0, v1 - v0), steps = Math.max(1, Math.ceil(segLen / 4.0));
    const tu = (u1 - u0) / segLen, tv = (v1 - v0) / segLen;
    const [m0u, m0v] = miters[seg]!, [m1u, m1v] = miters[seg + 1]!;

    for (let k = 0; k < steps; k++) {
      const tA = k / steps, tB = (k + 1) / steps;
      const ua = u0 + (u1 - u0) * tA, va = v0 + (v1 - v0) * tA, ub = u0 + (u1 - u0) * tB, vb = v0 + (v1 - v0) * tB;
      const nau = m0u + (m1u - m0u) * tA, nav = m0v + (m1v - m0v) * tA, nbu = m0u + (m1u - m0u) * tB, nbv = m0v + (m1v - m0v) * tB;
      const ya = f.tunnelFloorY(ua, va), yb = f.tunnelFloorY(ub, vb);
      const yBaseA = Math.min(ya, f.groundY(ua, va)) - mToU(0.65), yBaseB = Math.min(yb, f.groundY(ub, vb)) - mToU(0.65);
      const ySa = ya + mToU(springHM), ySb = yb + mToU(springHM);
      const pA = (lat: number): Point2 => f.at(ua + nau * lat, va + nav * lat);
      const pB = (lat: number): Point2 => f.at(ub + nbu * lat, vb + nbv * lat);

      const edge = halfW + 0.12, fC0 = f.at(ua, va), fC1 = f.at(ub, vb);
      const fL0 = pA(-edge), fR0 = pA(edge), fL1 = pB(-edge), fR1 = pB(edge);
      const yFL0 = Math.max(ya, f.tunnelFloorY(ua - nau * edge, va - nav * edge)), yFR0 = Math.max(ya, f.tunnelFloorY(ua + nau * edge, va + nav * edge));
      const yFL1 = Math.max(yb, f.tunnelFloorY(ub - nbu * edge, vb - nbv * edge)), yFR1 = Math.max(yb, f.tunnelFloorY(ub + nbu * edge, vb + nbv * edge));
      m.face([[fL0[0], yFL0, fL0[1]], [fC0[0], ya, fC0[1]], [fC1[0], yb, fC1[1]], [fL1[0], yFL1, fL1[1]]], MAT.basalt!, 0.88);
      m.face([[fC0[0], ya, fC0[1]], [fR0[0], yFR0, fR0[1]], [fR1[0], yFR1, fR1[1]], [fC1[0], yb, fC1[1]]], MAT.basalt!, 0.88);
      if (streetEntryApron && seg === 0 && k === 0) {
        const aL = f.at(ua - tu * 0.9 - nau * edge, va - tv * 0.9 - nav * edge), aR = f.at(ua - tu * 0.9 + nau * edge, va - tv * 0.9 + nav * edge);
        const yAp = f.groundY(ua - tu * 0.9, va - tv * 0.9) - mToU(0.05);
        m.face([[aL[0], yAp, aL[1]], [aR[0], yAp, aR[1]], [fR0[0], yFR0, fR0[1]], [fL0[0], yFL0, fL0[1]]], MAT.basalt!, 0.84);
      }
      if (floorOnly) continue;

      for (const side of [-1, 1] as const) {
        const wA = pA(side * halfW), wB = pB(side * halfW), oA = pA(side * (halfW + wallT)), oB = pB(side * (halfW + wallT));
        const yDa = ya + mToU(1.1), yDb = yb + mToU(1.1);
        m.face([[wA[0], yBaseA, wA[1]], [wB[0], yBaseB, wB[1]], [wB[0], yDb, wB[1]], [wA[0], yDa, wA[1]]], MAT.greyTuff!, 0.74);
        m.face([[wA[0], yDa, wA[1]], [wB[0], yDb, wB[1]], [wB[0], ySb, wB[1]], [wA[0], ySa, wA[1]]], MAT.incertum!, 0.8);
        if (!roofed) {
          m.face([[oB[0], yBaseB, oB[1]], [oA[0], yBaseA, oA[1]], [oA[0], ySa, oA[1]], [oB[0], ySb, oB[1]]], MAT.incertum!, 0.84);
          m.face([[wA[0], ySa, wA[1]], [wB[0], ySb, wB[1]], [oB[0], ySb, oB[1]], [oA[0], ySa, oA[1]]], MAT.sarno!, 0.95);
          if (seg === 0 && k === 0) m.face([[wA[0], yBaseA, wA[1]], [oA[0], yBaseA, oA[1]], [oA[0], ySa, oA[1]], [wA[0], ySa, wA[1]]], MAT.sarno!, 0.88);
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
      if (seg === 0 && k === 0 && outerBulkheadTopM !== undefined) {
        const bulkTop = f.extY + mToU(outerBulkheadTopM);
        drawVaultHeadwall(m, pA, halfW, ySa, vaultRiseM, bulkTop, MAT.incertumDark!, true);
        quad(m, pA(-halfW), pA(-halfW - 1.5), yBaseA, bulkTop, MAT.incertumDark!, 0.76);
        quad(m, pA(halfW + 1.5), pA(halfW), yBaseA, bulkTop, MAT.incertumDark!, 0.76);
      }
      if (seg === pts.length - 2 && k === steps - 1 && innerHeadwallTopM !== undefined) {
        const crownTop = f.arenaY + mToU(innerHeadwallTopM);
        drawVaultHeadwall(m, pB, halfW, ySb, vaultRiseM, crownTop, MAT.greyTuff!, false);
        const cL = pB(-halfW - 0.15), cR = pB(halfW + 0.15);
        flatBand(m, cL, cR, f.at(ub - tu * 0.5 - nbu * (halfW + 0.15), vb - tv * 0.5 - nbv * (halfW + 0.15)), f.at(ub - tu * 0.5 + nbu * (halfW + 0.15), vb - tv * 0.5 + nbv * (halfW + 0.15)), crownTop, MAT.sarno!, 0.96);
      }
      if (withLamps && k % 2 === 1) {
        const um = (ua + ub) * 0.5, vm = (va + vb) * 0.5, ym = (ya + yb) * 0.5;
        const nmu = (nau + nbu) * 0.5, nmv = (nav + nbv) * 0.5;
        for (const side of [-1, 1] as const) {
          const [lx, lz] = f.at(um + nmu * side * (halfW - 0.16), vm + nmv * side * (halfW - 0.16));
          m.box(lx, ym + mToU(2.05), lz, mToU(0.24), mToU(0.26), mToU(0.24), lampGlow, f.yaw);
        }
      }
    }
  }
}

/** Builds all three entrance tunnels + grounded street approach ramps (bulkheads flush at rBack=32.35 m). */
function drawEntranceTunnels(m: CitySolids, f: AmphitheatreFrame): void {
  // 1. North main sloped entrance tunnel (straight along -u major axis; Golvin 4.26 m width, 3.80 m clear vault).
  drawTunnelRun(m, f, [[-73.2, 0], [-67.55, 0]], { halfW: 2.2, springHM: 1.05, vaultRiseM: 0, roofed: false, withLamps: false, streetEntryApron: true });
  drawTunnelRun(m, f, [[-67.55, 0], [-65.75, 0]], { halfW: 2.15, springHM: 0, vaultRiseM: 0, roofed: false, withLamps: false, floorOnly: true });
  drawTunnelRun(m, f, [[-65.75, 0], [-42.85, 0]], { halfW: 2.15, springHM: 2.35, vaultRiseM: 1.45, roofed: true, withLamps: true, innerHeadwallTopM: 5.95, outerBulkheadTopM: 7.55 });
  drawTunnelRun(m, f, [[-42.85, 0], [-33.0, 0]], { halfW: 2.15, springHM: 0, vaultRiseM: 0, roofed: false, withLamps: false, floorOnly: true });

  // 2. South main sloped entrance tunnel (dogleg SW from Bay 7 around Torre IV & city wall; watertight mitered corners).
  drawTunnelRun(m, f, [[53.8, 37.84], [50.2, 34.59]], { halfW: 2.2, springHM: 1.05, vaultRiseM: 0, roofed: false, withLamps: false, streetEntryApron: true });
  drawTunnelRun(m, f, [[50.2, 34.59], [48.86, 33.39]], { halfW: 2.15, springHM: 0, vaultRiseM: 0, roofed: false, withLamps: false, floorOnly: true });
  drawTunnelRun(m, f, [[48.86, 33.39], [47.2, 31.89], [50.2, 18.0], [48.8, 0.0], [42.85, 0.0]], { halfW: 2.15, springHM: 2.35, vaultRiseM: 1.45, roofed: true, withLamps: true, innerHeadwallTopM: 5.95, outerBulkheadTopM: 7.55 });
  drawTunnelRun(m, f, [[42.85, 0.0], [33.0, 0.0]], { halfW: 2.15, springHM: 0, vaultRiseM: 0, roofed: false, withLamps: false, floorOnly: true });

  // 3. Narrow west side passage (porta Libitinensis, straight along +v minor axis under WSW stair Arch 1).
  drawTunnelRun(m, f, [[0, 56.2], [0, 51.7]], { halfW: 1.02, springHM: 0.85, vaultRiseM: 0, roofed: false, withLamps: false, streetEntryApron: true });
  drawTunnelRun(m, f, [[0, 51.7], [0, 49.9]], { halfW: 0.98, springHM: 0, vaultRiseM: 0, roofed: false, withLamps: false, floorOnly: true });
  drawTunnelRun(m, f, [[0, 49.9], [0, 24.55]], { halfW: 0.98, springHM: 2.05, vaultRiseM: 0.85, roofed: true, withLamps: true, innerHeadwallTopM: 4.9, outerBulkheadTopM: 5.8 });
  drawTunnelRun(m, f, [[0, 24.55], [0, 17.2]], { halfW: 0.98, springHM: 0, vaultRiseM: 0, roofed: false, withLamps: false, floorOnly: true });
}

export function drawAmphitheatreExterior(m: CitySolids, f: AmphitheatreFrame): void {
  drawOuterFacadeAndAgger(m, f);
  drawExternalStaircases(m, f);
  drawEntranceTunnels(m, f);
}
