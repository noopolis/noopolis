// Interior bowl of the Amphitheatre of Pompeii (II.6.1, AD 79 state):
// sunken sand arena (66.8 x 35.1 m), 2.18 m Fourth-Style painted podium wall with Sarno coping,
// 35 grey-tuff seating rows (5 ima + 12 media + 18 summa, Mau 1899 Ch. XXIX), two praecinctiones with
// baltei and human-scale 2.15 m arched crypta vomitoria, radial scalae, dressed arena-gate cheeks,
// 60 semicircular-arched upper gallery boxes (summa crypta) with rear parapet doors, and velarium masts.
import { illuminated, type CitySolids, type Material } from "../../../shared/layout/index.ts";
import {
  AMPHITHEATRE_PLAN as P, AMPH_MAT as MAT, VOMITORIUM_BAYS, bayAngles, bayLight, clipBayForGate, mToU,
  type AmphitheatreFrame,
} from "./pompeii-amphitheatre-plan.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

const quad = (m: CitySolids, a: Point2, b: Point2, y0: number, y1: number, mat: Material, light: number): void => {
  m.face([[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], mat, light);
};

const flatBand = (
  m: CitySolids, in0: Point2, in1: Point2, out0: Point2, out1: Point2, y: number, mat: Material, light: number,
): void => {
  m.face([[out0[0], y, out0[1]], [out1[0], y, out1[1]], [in1[0], y, in1[1]], [in0[0], y, in0[1]]], mat, light);
};

const lerp2 = (p: Point2, q: Point2, t: number): Point2 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];

/** Draws a semicircular arched portal face (voussoir arch ring + spandrel + recessed vaulted passage). */
export function drawArchedPortal(
  m: CitySolids,
  frontL: Point2,
  frontR: Point2,
  backL: Point2,
  backR: Point2,
  yBot: number,
  ySpring: number,
  yCrown: number,
  yTop: number,
  light: number,
  archMat: Material,
  spandrelMat: Material,
  deepBack: boolean,
): void {
  const segs = 5;
  const rise = Math.max(0.02, yCrown - ySpring);
  quad(m, frontL, backL, yBot, ySpring, MAT.incertumDark!, 0.62);
  quad(m, backR, frontR, yBot, ySpring, MAT.incertumDark!, 0.62);
  if (deepBack) quad(m, backL, backR, yBot, yCrown, MAT.shade!, 0.42);

  for (let s = 0; s < segs; s++) {
    const phi0 = Math.PI * (1 - s / segs), phi1 = Math.PI * (1 - (s + 1) / segs);
    const u0 = 0.5 + 0.5 * Math.cos(phi0), u1 = 0.5 + 0.5 * Math.cos(phi1);
    const y0 = ySpring + rise * Math.sin(phi0), y1 = ySpring + rise * Math.sin(phi1);
    const f0 = lerp2(frontL, frontR, u0), f1 = lerp2(frontL, frontR, u1);
    const b0 = lerp2(backL, backR, u0), b1 = lerp2(backL, backR, u1);
    const rim0 = Math.min(yTop, y0 + mToU(0.24)), rim1 = Math.min(yTop, y1 + mToU(0.24));
    // Vault soffit curving back into the passage.
    m.face([[b0[0], y0, b0[1]], [f0[0], y0, f0[1]], [f1[0], y1, f1[1]], [b1[0], y1, b1[1]]], MAT.incertumDark!, 0.52 + 0.14 * Math.sin((phi0 + phi1) * 0.5));
    // Dressed arch voussoir band + spandrel up to yTop.
    m.face([[f0[0], y0, f0[1]], [f1[0], y1, f1[1]], [f1[0], rim1, f1[1]], [f0[0], rim0, f0[1]]], archMat, light * 0.96);
    if (yTop > Math.max(rim0, rim1) + 0.005) {
      m.face([[f0[0], rim0, f0[1]], [f1[0], rim1, f1[1]], [f1[0], yTop, f1[1]], [f0[0], yTop, f0[1]]], spandrelMat, light);
    }
  }
}

function drawArenaFloor(m: CitySolids, f: AmphitheatreFrame): void {
  const { bays } = P;
  const outerRing: Point3[] = [];
  const innerTrack: Point3[] = [];
  for (let i = 0; i < bays; i++) {
    const [, mid] = bayAngles(i, bays);
    const [ox, oz] = f.ringAt(0.25, mid);
    const [ix, iz] = f.ringAt(-4.2, mid);
    outerRing.push([ox, f.arenaY, oz]);
    innerTrack.push([ix, f.arenaY + 0.008, iz]);
  }
  m.face(outerRing, MAT.arenaSand!, 0.96);
  m.face(innerTrack, MAT.arenaSandInner!, 0.94);

  const kerbY = f.arenaY + mToU(0.12);
  for (let i = 0; i < bays; i++) {
    const [raw0, mid, raw1] = bayAngles(i, bays);
    const span = clipBayForGate(i, raw0, raw1, 0, 0);
    if (!span) continue;
    const [a0, a1] = span;
    const in0 = f.ringAt(-0.45, a0), in1 = f.ringAt(-0.45, a1);
    const out0 = f.ringAt(0.05, a0), out1 = f.ringAt(0.05, a1);
    flatBand(m, in0, in1, out0, out1, kerbY, MAT.sarno!, 0.9);
    quad(m, in0, in1, f.arenaY, kerbY, MAT.greyTuff!, bayLight(f.normalAt(mid + Math.PI)));
  }
}

/** 2.18 m arena podium wall with framed AD 79 Fourth-Style orthostate fresco panels and Sarno coping. */
function drawPaintedPodium(m: CitySolids, f: AmphitheatreFrame): void {
  const { bays, podiumHeightM: podH, podiumWidthM: podW } = P;
  const y0 = f.arenaY;
  const yDado = y0 + mToU(0.42);
  const yRailBot = y0 + mToU(0.5);
  const yPanelTop = y0 + mToU(1.76);
  const yFriezeTop = y0 + mToU(1.98);
  const yCopingTop = y0 + mToU(podH);
  const panelColors: readonly Material[] = [MAT.podiumRed!, MAT.podiumOchre!, MAT.podiumDark!, MAT.podiumRed!];
  const innerAccent: readonly Material[] = [MAT.podiumDark!, MAT.podiumRed!, MAT.podiumOchre!, MAT.podiumOchre!];
  const brazierGlow = illuminated("#f4b759");

  for (let i = 0; i < bays; i++) {
    const [raw0, mid, raw1] = bayAngles(i, bays);
    const span = clipBayForGate(i, raw0, raw1, 0, 0);
    if (!span) continue;
    const [a0, a1] = span;
    const inLight = bayLight(f.normalAt(mid + Math.PI));
    const p0 = f.ringAt(0, a0), p1 = f.ringAt(0, a1);
    const c0 = f.ringAt(-0.08, a0), c1 = f.ringAt(-0.08, a1);
    const b0 = f.ringAt(podW, a0), b1 = f.ringAt(podW, a1);

    // Lower dark marble-imitation socle + narrow cream plinth rail.
    quad(m, p0, p1, y0, yDado, MAT.podiumDark!, inLight * 0.9);
    quad(m, p0, p1, yDado, yRailBot, MAT.plasterCream!, inLight * 0.96);

    // Architectural Fourth-Style orthostate panel with slender cream pilasters and framed top/bottom border bands.
    const aL = a0 + (a1 - a0) * 0.07, aR = a1 - (a1 - a0) * 0.07;
    const aFL = a0 + (a1 - a0) * 0.16, aFR = a1 - (a1 - a0) * 0.16;
    const pL = f.ringAt(0, aL), pR = f.ringAt(0, aR);
    const fL = f.ringAt(-0.015, aFL), fR = f.ringAt(-0.015, aFR);
    quad(m, p0, pL, yRailBot, yPanelTop, MAT.plasterCream!, inLight * 0.98);
    quad(m, pL, pR, yRailBot, yPanelTop, panelColors[i % panelColors.length]!, inLight);
    quad(m, pR, p1, yRailBot, yPanelTop, MAT.plasterCream!, inLight * 0.98);
    // Subtle dark/ochre inner painted border rail (never flat white squares).
    quad(m, fL, fR, y0 + mToU(0.64), y0 + mToU(0.71), innerAccent[i % innerAccent.length]!, inLight * 0.94);
    quad(m, fL, fR, y0 + mToU(1.56), y0 + mToU(1.63), innerAccent[i % innerAccent.length]!, inLight * 0.94);

    // Continuous cream upper painted frieze + overhanging Sarno limestone inscription coping.
    quad(m, p0, p1, yPanelTop, yFriezeTop, MAT.plasterCream!, inLight * 0.96);
    quad(m, c0, c1, yFriezeTop, yCopingTop, MAT.sarno!, inLight * 1.02);
    flatBand(m, c0, c1, b0, b1, yCopingTop, MAT.limestone!, 0.98);

    if (i % 6 === 3) {
      const [bx, bz] = f.ringAt(podW * 0.48, mid);
      m.box(bx, yCopingTop, bz, mToU(0.45), mToU(0.7), mToU(0.45), MAT.bronze!, f.yaw + mid);
      m.box(bx, yCopingTop + mToU(0.7), bz, mToU(0.55), mToU(0.32), mToU(0.55), brazierGlow, f.yaw + mid);
    }
  }
}

/** Human-scale 2.15 m arched crypta vomitoria cutting cleanly through lower balteus and media rows 0..3. */
function drawLowerVomitorium(m: CitySolids, f: AmphitheatreFrame, a0: number, a1: number, mid: number): void {
  const inLight = bayLight(f.normalAt(mid + Math.PI));
  const yWalk = f.arenaY + mToU(3.88);
  const yBalTop = f.arenaY + mToU(4.9);
  const ySpring = yWalk + mToU(1.5);
  const yCrown = yWalk + mToU(2.15);
  const yPortalTop = f.arenaY + mToU(6.22); // top of media row 3 (4.9 + 4 * 0.33)
  const rWall0 = 6.65, rBack = 10.2;
  const aL = a0 + (a1 - a0) * 0.25, aR = a1 - (a1 - a0) * 0.25;
  const aWL = a0 + (a1 - a0) * 0.17, aWR = a1 - (a1 - a0) * 0.17;

  // Flanking balteus segments on left and right of the portal opening.
  quad(m, f.ringAt(rWall0, a0), f.ringAt(rWall0, aL), yWalk, yBalTop - mToU(0.14), MAT.greyTuff!, inLight * 0.92);
  quad(m, f.ringAt(rWall0, aR), f.ringAt(rWall0, a1), yWalk, yBalTop - mToU(0.14), MAT.greyTuff!, inLight * 0.92);
  quad(m, f.ringAt(rWall0, a0), f.ringAt(rWall0, aL), yBalTop - mToU(0.14), yBalTop, MAT.sarno!, inLight);
  quad(m, f.ringAt(rWall0, aR), f.ringAt(rWall0, a1), yBalTop - mToU(0.14), yBalTop, MAT.sarno!, inLight);
  flatBand(m, f.ringAt(rWall0, a0), f.ringAt(rWall0, aL), f.ringAt(7.0, a0), f.ringAt(7.0, aL), yBalTop, MAT.limestone!, 0.96);
  flatBand(m, f.ringAt(rWall0, aR), f.ringAt(rWall0, a1), f.ringAt(7.0, aR), f.ringAt(7.0, a1), yBalTop, MAT.limestone!, 0.96);

  // Dressed tuff portal frame rising above the balteus + 2.15 m arched vaulted crypta passage.
  const fL = f.ringAt(rWall0, aL), fR = f.ringAt(rWall0, aR);
  const oL = f.ringAt(rWall0, aWL), oR = f.ringAt(rWall0, aWR);
  const bL = f.ringAt(rBack, aL), bR = f.ringAt(rBack, aR);
  const obL = f.ringAt(rBack, aWL), obR = f.ringAt(rBack, aWR);
  quad(m, oL, fL, yBalTop, yPortalTop, MAT.greyTuff!, inLight * 0.94);
  quad(m, fR, oR, yBalTop, yPortalTop, MAT.greyTuff!, inLight * 0.94);
  drawArchedPortal(m, fL, fR, bL, bR, yWalk, ySpring, yCrown, yPortalTop, inLight, MAT.brick!, MAT.greyTuff!, true);

  // Recessed floor slab + solid stepped stone parapet cheeks closing cut ends of media rows 0..3.
  flatBand(m, fL, fR, bL, bR, yWalk, MAT.basalt!, 0.72);
  quad(m, obL, oL, yBalTop, yPortalTop, MAT.greyTuffDark!, 0.8);
  quad(m, oR, obR, yBalTop, yPortalTop, MAT.greyTuffDark!, 0.8);
  flatBand(m, oL, oR, obL, obR, yPortalTop, MAT.sarno!, 0.95);
}

/** Draws a praecinctio walkway + dividing balteus parapet wall (with 2.15 m arched vomitoria on lower ring). */
function drawPraecinctio(
  m: CitySolids, f: AmphitheatreFrame,
  rWalk0: number, rWall0: number, rWall1: number, yWalkM: number, yWallTopM: number, withVomitoria: boolean,
): void {
  const { bays } = P;
  const yWalk = f.arenaY + mToU(yWalkM);
  const yTop = f.arenaY + mToU(yWallTopM);
  const yCop = yTop - mToU(0.14);

  for (let i = 0; i < bays; i++) {
    const [raw0, mid, raw1] = bayAngles(i, bays);
    const span = clipBayForGate(i, raw0, raw1, rWalk0, yWalkM);
    if (!span) continue;
    const [a0, a1] = span;
    const inLight = bayLight(f.normalAt(mid + Math.PI));
    const w0 = f.ringAt(rWalk0, a0), w1 = f.ringAt(rWalk0, a1);
    const p0 = f.ringAt(rWall0, a0), p1 = f.ringAt(rWall0, a1);
    const q0 = f.ringAt(rWall1, a0), q1 = f.ringAt(rWall1, a1);

    flatBand(m, w0, w1, p0, p1, yWalk, MAT.sarno!, 0.96);

    if (withVomitoria && VOMITORIUM_BAYS.has(i) && clipBayForGate(i, raw0, raw1, 10.2, 6.22) !== null) {
      drawLowerVomitorium(m, f, a0, a1, mid);
      continue;
    }
    quad(m, p0, p1, yWalk, yCop, MAT.greyTuff!, inLight * 0.92);
    quad(m, p0, p1, yCop, yTop, MAT.sarno!, inLight);
    flatBand(m, p0, p1, q0, q1, yTop, MAT.limestone!, 0.96);
  }
}

/** Draws all 35 stepped Nocera grey-tuff seating rows (5 ima + 12 media + 18 summa) + radial scalae. */
function drawCaveaRows(m: CitySolids, f: AmphitheatreFrame): void {
  const { bays, tiers } = P;
  const isScala = (tierId: "ima" | "media" | "summa", i: number): boolean => {
    if (tierId === "ima") return i === 6 || i === 12 || i === 18 || i === 24 || i === 38 || i === 52;
    if (tierId === "media") return i % 5 === 2 && i !== 0 && i !== 30;
    return i % 3 === 1;
  };

  for (const tier of tiers) {
    for (let r = 0; r < tier.rows; r++) {
      const rIn = tier.rStartM + r * tier.rowDepthM;
      const rOut = rIn + tier.rowDepthM;
      const yBotM = tier.yStartM + r * tier.rowRiseM;
      const yTopM = yBotM + tier.rowRiseM;
      const yBot = f.arenaY + mToU(yBotM);
      const yTop = f.arenaY + mToU(yTopM);
      const yMid = (yBot + yTop) * 0.5;
      const rMid = (rIn + rOut) * 0.5;
      const benchTread = r % 2 === 0 ? MAT.greyTuff! : MAT.sarno!;
      const benchRiser = MAT.greyTuffDark!;

      for (let i = 0; i < bays; i++) {
        const [raw0, mid, raw1] = bayAngles(i, bays);
        const span = clipBayForGate(i, raw0, raw1, rIn, yTopM);
        if (!span) continue;
        const [a0, a1] = span;
        const inLight = bayLight(f.normalAt(mid + Math.PI));

        const emitBench = (uA: number, uB: number): void => {
          const p0 = f.ringAt(rIn, uA), p1 = f.ringAt(rIn, uB);
          const q0 = f.ringAt(rOut, uA), q1 = f.ringAt(rOut, uB);
          quad(m, p0, p1, yBot, yTop, benchRiser, inLight * 0.82);
          flatBand(m, p0, p1, q0, q1, yTop, benchTread, 0.94);
        };

        // Cut media rows 0..3 cleanly around the 2.15 m arched vomitorium portals.
        if (tier.id === "media" && r < 4 && VOMITORIUM_BAYS.has(i)) {
          const vL = a0 + (a1 - a0) * 0.17, vR = a1 - (a1 - a0) * 0.17;
          emitBench(a0, vL);
          emitBench(vR, a1);
          continue;
        }

        if (isScala(tier.id, i)) {
          const sL = a0 + (a1 - a0) * 0.36, sR = a0 + (a1 - a0) * 0.64;
          emitBench(a0, sL);
          emitBench(sR, a1);
          const m0 = f.ringAt(rIn, sL), m1 = f.ringAt(rIn, sR);
          const h0 = f.ringAt(rMid, sL), h1 = f.ringAt(rMid, sR);
          const e0 = f.ringAt(rOut, sL), e1 = f.ringAt(rOut, sR);
          quad(m, m0, m1, yBot, yMid, MAT.incertumDark!, inLight * 0.72);
          flatBand(m, m0, m1, h0, h1, yMid, MAT.limestone!, 0.88);
          quad(m, h0, h1, yMid, yTop, MAT.incertumDark!, inLight * 0.72);
          flatBand(m, h0, h1, e0, e1, yTop, MAT.limestone!, 0.88);
        } else {
          emitBench(a0, a1);
        }
      }
    }

    if (tier.id === "ima") drawTribunaliaAndCheeks(m, f);
  }
}

/** Low dividing walls for VIP tribunalia boxes and solid dressed 3D tuff cheek walls at all 3 arena gates. */
function drawTribunaliaAndCheeks(m: CitySolids, f: AmphitheatreFrame): void {
  const { bays } = P;
  for (const bayEdge of [13, 17, 43, 47]) {
    const [a0] = bayAngles(bayEdge, bays);
    const p0 = f.ringAt(0.9, a0), p1 = f.ringAt(5.4, a0);
    const y0 = f.arenaY + mToU(2.18), y1 = f.arenaY + mToU(3.88);
    m.face([[p0[0], y0, p0[1]], [p1[0], y0, p1[1]], [p1[0], y1 + mToU(0.72), p1[1]], [p0[0], y0 + mToU(0.72), p0[1]]], MAT.greyTuff!, 0.88);
  }

  // Solid 0.45 m thick dressed stone cheek walls closing cut bench ends smoothly on North & South axial gates.
  const cheekT = 0.45;
  for (const signU of [-1, 1] as const) {
    const uIn = signU * (P.arenaMajorM / 2);
    const uOut = signU * (P.arenaMajorM / 2 + 9.45);
    const yLo = f.arenaY + mToU(2.18), yHi = f.arenaY + mToU(5.95);
    for (const sideV of [-1, 1] as const) {
      const vIn = sideV * 2.15, vOut = sideV * (2.15 + cheekT);
      const a0 = f.at(uIn, vIn), a1 = f.at(uOut, vIn);
      const b0 = f.at(uIn, vOut), b1 = f.at(uOut, vOut);
      // Inner passage face + outer face + sloped Sarno coping top + front podium nose.
      m.face([[a0[0], f.arenaY, a0[1]], [a1[0], f.arenaY, a1[1]], [a1[0], yHi, a1[1]], [a0[0], yLo, a0[1]]], MAT.greyTuff!, 0.84);
      m.face([[b1[0], f.arenaY, b1[1]], [b0[0], f.arenaY, b0[1]], [b0[0], yLo, b0[1]], [b1[0], yHi, b1[1]]], MAT.greyTuffDark!, 0.78);
      m.face([[a0[0], yLo, a0[1]], [a1[0], yHi, a1[1]], [b1[0], yHi, b1[1]], [b0[0], yLo, b0[1]]], MAT.sarno!, 0.96);
      quad(m, a0, b0, f.arenaY, yLo, MAT.sarno!, 0.9);
    }
  }

  // Solid 0.40 m thick dressed tuff cheek walls closing the West narrow passage (porta Libitinensis) cut ends.
  const vInW = P.arenaMinorM / 2, vOutW = vInW + 7.0;
  const yLoW = f.arenaY + mToU(2.18), yHiW = f.arenaY + mToU(4.9);
  for (const sideU of [-1, 1] as const) {
    const uIn = sideU * 1.0, uOut = sideU * 1.42;
    const a0 = f.at(uIn, vInW), a1 = f.at(uIn, vOutW);
    const b0 = f.at(uOut, vInW), b1 = f.at(uOut, vOutW);
    m.face([[a0[0], f.arenaY, a0[1]], [a1[0], f.arenaY, a1[1]], [a1[0], yHiW, a1[1]], [a0[0], yLoW, a0[1]]], MAT.greyTuff!, 0.84);
    m.face([[b1[0], f.arenaY, b1[1]], [b0[0], f.arenaY, b0[1]], [b0[0], yLoW, b0[1]], [b1[0], yHiW, b1[1]]], MAT.greyTuffDark!, 0.78);
    m.face([[a0[0], yLoW, a0[1]], [a1[0], yHiW, a1[1]], [b1[0], yHiW, b1[1]], [b0[0], yLoW, b0[1]]], MAT.sarno!, 0.96);
    quad(m, a0, b0, f.arenaY, yLoW, MAT.sarno!, 0.9);
  }
}

/** Upper gallery boxes (summa crypta, P-LOD space-5..84) with semicircular arched fronts, rear parapet doors & velarium masts. */
function drawSummaGalleryAndVelarium(m: CitySolids, f: AmphitheatreFrame): void {
  const { bays } = P;
  const rInner = 29.8, rBoxBack = 31.65, rWallOut = 32.35;
  const yFloor = f.arenaY + mToU(14.38);
  const yBreast = yFloor + mToU(0.92);
  const ySpring = yFloor + mToU(1.62);
  const yCrown = yFloor + mToU(2.26);
  const yParapetTop = f.extY + mToU(P.summaParapetTopAboveExtM);
  const yWalkExt = f.extY + mToU(P.lowerWallHeightM);
  const yRoof = yParapetTop - mToU(0.14);

  for (let i = 0; i < bays; i++) {
    const [a0, mid, a1] = bayAngles(i, bays);
    const outN = f.normalAt(mid), inLight = bayLight([-outN[0], -outN[1]]), outLight = bayLight(outN);
    const i0 = f.ringAt(rInner, a0), i1 = f.ringAt(rInner, a1);
    const b0 = f.ringAt(rBoxBack, a0), b1 = f.ringAt(rBoxBack, a1);
    const o0 = f.ringAt(rWallOut, a0), o1 = f.ringAt(rWallOut, a1);

    // Box floor slab, low front breast parapet, and radial masonry partition wall.
    flatBand(m, i0, i1, b0, b1, yFloor, MAT.sarno!, 0.92);
    quad(m, i0, b0, yFloor, yRoof, MAT.incertum!, 0.78);

    // Semicircular arched box front (attested in AD 59 Riot fresco, Mau 1899 Ch. XXIX).
    const aL = a0 + (a1 - a0) * 0.14, aR = a1 - (a1 - a0) * 0.14;
    const iL = f.ringAt(rInner, aL), iR = f.ringAt(rInner, aR);
    const pL = f.ringAt(rInner + 0.35, aL), pR = f.ringAt(rInner + 0.35, aR);
    // A box with a door behind it is the way down into the seats: no parapet stands across it.
    const hasDoor = i % 3 === 1, ySill = hasDoor ? yFloor : yBreast;
    if (!hasDoor) quad(m, i0, i1, yFloor, yBreast, MAT.plasterCream!, inLight);
    quad(m, i0, iL, ySill, yRoof, MAT.greyTuff!, inLight * 0.92);
    quad(m, iR, i1, ySill, yRoof, MAT.greyTuff!, inLight * 0.92);
    drawArchedPortal(m, iL, iR, pL, pR, ySill, ySpring, yCrown, yRoof, inLight, MAT.sarno!, MAT.plasterCream!, false);

    // Solid roof deck closing the gallery cleanly up to the parapet wall (zero sky holes).
    flatBand(m, i0, i1, o0, o1, yRoof, MAT.incertum!, 0.9);

    // Solid rear parapet wall with arched entrance doors on every 3rd bay (steps: pompeii-amphitheatre-doors.ts).
    if (hasDoor) {
      const dL = a0 + (a1 - a0) * 0.34, dR = a1 - (a1 - a0) * 0.34;
      const bL = f.ringAt(rBoxBack, dL), bR = f.ringAt(rBoxBack, dR);
      const mL = f.ringAt(rBoxBack + 0.32, dL), mR = f.ringAt(rBoxBack + 0.32, dR);
      const oL = f.ringAt(rWallOut, dL), oR = f.ringAt(rWallOut, dR);
      const omL = f.ringAt(rWallOut - 0.32, dL), omR = f.ringAt(rWallOut - 0.32, dR);
      const yDoorSpringIn = yFloor + mToU(1.55), yDoorCrownIn = yFloor + mToU(2.05);
      const yDoorSpringOut = yWalkExt + mToU(2.0), yDoorCrownOut = yWalkExt + mToU(2.55);

      // Inner box wall with shaded arched entrance portal (open through the wall to the terrace).
      quad(m, b0, bL, yFloor, yParapetTop, MAT.incertum!, inLight * 0.88);
      quad(m, bR, b1, yFloor, yParapetTop, MAT.incertum!, inLight * 0.88);
      drawArchedPortal(m, bL, bR, mL, mR, yFloor, yDoorSpringIn, yDoorCrownIn, yParapetTop, inLight, MAT.greyTuff!, MAT.incertum!, false);

      // Outer parapet wall with matching shaded arched doorway opening off the +8.6 m ambulatory terrace.
      quad(m, o0, oL, yWalkExt, yParapetTop, MAT.incertum!, outLight);
      quad(m, oR, o1, yWalkExt, yParapetTop, MAT.incertum!, outLight);
      drawArchedPortal(m, oL, oR, omL, omR, yWalkExt, yDoorSpringOut, yDoorCrownOut, yParapetTop, outLight, MAT.greyTuff!, MAT.incertum!, false);
    } else {
      quad(m, b0, b1, yFloor, yParapetTop, MAT.incertum!, inLight * 0.88);
      quad(m, o0, o1, yWalkExt, yParapetTop, MAT.incertum!, outLight);
    }
    flatBand(m, b0, b1, o0, o1, yParapetTop, MAT.sarno!, 0.98);

    // Perforated Sarno stone velarium mast corbel sockets (attested in situ) + reconstructed timber masts.
    if (i % 2 === 0) {
      const [cx, cz] = f.ringAt(rWallOut + 0.25, mid);
      m.box(cx, yParapetTop - mToU(0.9), cz, mToU(0.55), mToU(0.75), mToU(0.6), MAT.sarno!, f.yaw + mid);
      m.box(cx, yParapetTop - mToU(0.15), cz, mToU(0.24), mToU(2.9), mToU(0.24), MAT.timber!, f.yaw + mid);
    }
  }
}

export function drawAmphitheatreCavea(m: CitySolids, f: AmphitheatreFrame): void {
  drawArenaFloor(m, f);
  drawPaintedPodium(m, f);
  drawCaveaRows(m, f);
  // Lower praecinctio + balteus with 12 human-scale 2.15 m arched crypta vomitoria.
  drawPraecinctio(m, f, 5.4, 6.65, 7.0, 3.88, 4.9, true);
  // Upper praecinctio + balteus between media and summa cavea.
  drawPraecinctio(m, f, 16.6, 17.75, 18.1, 8.86, 9.7, false);
  drawSummaGalleryAndVelarium(m, f);
}
