// Interior bowl of the Amphitheatre of Pompeii (II.6.1, AD 79 state):
// sunken sand arena (66.8 x 35.1 m), 2.18 m Fourth-Style painted podium wall with Sarno coping,
// 35 grey-tuff seating rows (5 ima + 12 media + 18 summa, Mau 1899), two praecinctiones with
// baltei and arched crypta vomitoria, radial scalae, 60 arched upper gallery boxes (summa crypta)
// and attested stone velarium mast corbels with reconstructed timber masts.
import { illuminated, type CitySolids, type Material } from "../../../shared/layout/index.ts";
import {
  AMPHITHEATRE_PLAN as P, AMPH_MAT as MAT, bayAngles, bayLight, clipBayForGate, mToU,
  type AmphitheatreFrame,
} from "./pompeii-amphitheatre-plan.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

const quad = (
  m: CitySolids,
  a: Point2,
  b: Point2,
  y0: number,
  y1: number,
  mat: Material,
  light: number,
): void => {
  m.face([[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], mat, light);
};

const flatBand = (
  m: CitySolids,
  in0: Point2,
  in1: Point2,
  out0: Point2,
  out1: Point2,
  y: number,
  mat: Material,
  light: number,
): void => {
  m.face([[out0[0], y, out0[1]], [out1[0], y, out1[1]], [in1[0], y, in1[1]], [in0[0], y, in0[1]]], mat, light);
};

function drawArenaFloor(m: CitySolids, f: AmphitheatreFrame): void {
  const { bays } = P;
  // Slightly wider than arena edge (+0.25 m) so it tucks seamlessly beneath the podium wall plinth.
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

  // Sarno stone drainage kerb ringing the foot of the podium wall (cut at the three arena gates).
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

/** 2.18 m arena podium wall with AD 79 Fourth-Style painted panels (Mazois / Mau 1899) and Sarno coping. */
function drawPaintedPodium(m: CitySolids, f: AmphitheatreFrame): void {
  const { bays, podiumHeightM: podH, podiumWidthM: podW } = P;
  const y0 = f.arenaY;
  const yDado = y0 + mToU(0.42);
  const yPanelTop = y0 + mToU(1.78);
  const yFriezeTop = y0 + mToU(1.98);
  const yCopingTop = y0 + mToU(podH);
  const panelColors: readonly Material[] = [MAT.podiumRed!, MAT.podiumOchre!, MAT.podiumDark!, MAT.podiumRed!];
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

    // Lower painted socle/dado + alternating Fourth-Style orthostate fresco panel + cream frieze + Sarno coping.
    quad(m, p0, p1, y0, yDado, MAT.podiumDark!, inLight * 0.92);
    const aL = a0 + (a1 - a0) * 0.1, aR = a1 - (a1 - a0) * 0.1;
    const pL = f.ringAt(0, aL), pR = f.ringAt(0, aR);
    quad(m, p0, pL, yDado, yPanelTop, MAT.plasterCream!, inLight);
    quad(m, pL, pR, yDado, yPanelTop, panelColors[i % panelColors.length]!, inLight);
    quad(m, pR, p1, yDado, yPanelTop, MAT.plasterCream!, inLight);
    // Subtle inner heraldic medallion / combat frieze band on every second bay.
    if (i % 2 === 0) {
      const mL = f.ringAt(-0.03, a0 + (a1 - a0) * 0.34), mR = f.ringAt(-0.03, a0 + (a1 - a0) * 0.66);
      quad(m, mL, mR, y0 + mToU(0.78), y0 + mToU(1.42), MAT.plasterCream!, inLight * 1.02);
    }
    quad(m, p0, p1, yPanelTop, yFriezeTop, MAT.plasterCream!, inLight * 0.96);
    // Overhanging pale Sarno limestone coping slab where donor inscriptions were cut.
    quad(m, c0, c1, yFriezeTop, yCopingTop, MAT.sarno!, inLight * 1.02);
    flatBand(m, c0, c1, b0, b1, yCopingTop, MAT.limestone!, 0.98);

    // Warm bronze tripod braziers at 10 intervals along the podium coping for dusk/night illumination.
    if (i % 6 === 3) {
      const [bx, bz] = f.ringAt(podW * 0.48, mid);
      m.box(bx, yCopingTop, bz, mToU(0.45), mToU(0.7), mToU(0.45), MAT.bronze!, f.yaw + mid);
      m.box(bx, yCopingTop + mToU(0.7), bz, mToU(0.55), mToU(0.32), mToU(0.55), brazierGlow, f.yaw + mid);
    }
  }
}

/** Draws a praecinctio walkway + dividing balteus parapet wall with optional arched crypta vomitoria. */
function drawPraecinctio(
  m: CitySolids,
  f: AmphitheatreFrame,
  rWalk0: number,
  rWall0: number,
  rWall1: number,
  yWalkM: number,
  yWallTopM: number,
  vomitoriaEvery: number,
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

    // Pale Sarno limestone walkway ring.
    flatBand(m, w0, w1, p0, p1, yWalk, MAT.sarno!, 0.96);

    // Balteus dividing wall + Sarno coping (with dark vaulted vomitorium doorway from internal crypta).
    const hasVom = vomitoriaEvery > 0 && i % vomitoriaEvery === 3 && clipBayForGate(i, raw0, raw1, rWall1, yWallTopM) !== null;
    if (hasVom) {
      const aL = a0 + (a1 - a0) * 0.28, aR = a1 - (a1 - a0) * 0.28;
      const pL = f.ringAt(rWall0, aL), pR = f.ringAt(rWall0, aR);
      const qL = f.ringAt(rWall1 + 1.1, aL), qR = f.ringAt(rWall1 + 1.1, aR);
      const yLint = yWalk + mToU(Math.min(0.82, (yWallTopM - yWalkM) * 0.8));
      quad(m, p0, pL, yWalk, yCop, MAT.greyTuff!, inLight * 0.92);
      quad(m, pR, p1, yWalk, yCop, MAT.greyTuff!, inLight * 0.92);
      quad(m, pL, pR, yLint, yCop, MAT.brick!, inLight * 0.9);
      // Recessed dark vomitorium mouth opening onto the lower praecinctio (ref-cavea.jpg).
      quad(m, qL, qR, yWalk, yLint, MAT.shade!, 0.5);
      quad(m, pL, qL, yWalk, yLint, MAT.incertumDark!, 0.65);
      quad(m, qR, pR, yWalk, yLint, MAT.incertumDark!, 0.65);
    } else {
      quad(m, p0, p1, yWalk, yCop, MAT.greyTuff!, inLight * 0.92);
    }
    quad(m, p0, p1, yCop, yTop, MAT.sarno!, inLight);
    flatBand(m, p0, p1, q0, q1, yTop, MAT.limestone!, 0.96);
  }
}

/** Draws all 35 stepped Nocera grey-tuff seating rows (5 ima + 12 media + 18 summa) + radial scalae. */
function drawCaveaRows(m: CitySolids, f: AmphitheatreFrame): void {
  const { bays, tiers } = P;
  // Angular bays carrying stepped radial aisles (scalae) per tier, avoiding tunnel openings.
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
      // Subtle alternating stone tone across benches so individual seating rows read clearly at all zooms.
      const benchTread = r % 2 === 0 ? MAT.greyTuff! : MAT.sarno!;
      const benchRiser = MAT.greyTuffDark!;

      for (let i = 0; i < bays; i++) {
        const [raw0, mid, raw1] = bayAngles(i, bays);
        const span = clipBayForGate(i, raw0, raw1, rIn, yTopM);
        if (!span) continue;
        const [a0, a1] = span;
        const inLight = bayLight(f.normalAt(mid + Math.PI));

        if (isScala(tier.id, i)) {
          // Radial aisle (scala): two half-height tuff stair steps per seat row flanked by seating on each side.
          const sL = a0 + (a1 - a0) * 0.36, sR = a0 + (a1 - a0) * 0.64;
          const emitBench = (uA: number, uB: number): void => {
            const p0 = f.ringAt(rIn, uA), p1 = f.ringAt(rIn, uB);
            const q0 = f.ringAt(rOut, uA), q1 = f.ringAt(rOut, uB);
            quad(m, p0, p1, yBot, yTop, benchRiser, inLight * 0.82);
            flatBand(m, p0, p1, q0, q1, yTop, benchTread, 0.94);
          };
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
          const p0 = f.ringAt(rIn, a0), p1 = f.ringAt(rIn, a1);
          const q0 = f.ringAt(rOut, a0), q1 = f.ringAt(rOut, a1);
          quad(m, p0, p1, yBot, yTop, benchRiser, inLight * 0.82);
          flatBand(m, p0, p1, q0, q1, yTop, benchTread, 0.94);
        }
      }
    }

    // Close open vertical ends where the ima cavea meets the axial & west tunnel vestibules.
    if (tier.id === "ima") drawTribunaliaAndCheeks(m, f);
  }
}

/** Low dividing walls for the east/west VIP tribunalia boxes and vertical ashlar cheeks at tunnel mouths. */
function drawTribunaliaAndCheeks(m: CitySolids, f: AmphitheatreFrame): void {
  const { bays } = P;
  // Magistrates' honour boxes (bisellia / tribunalia): low sloped tuff dividers following ima cavea beside east/west axes.
  for (const bayEdge of [13, 17, 43, 47]) {
    const [a0] = bayAngles(bayEdge, bays);
    const p0 = f.ringAt(0.9, a0), p1 = f.ringAt(5.4, a0);
    const y0 = f.arenaY + mToU(2.18), y1 = f.arenaY + mToU(3.88);
    m.face([[p0[0], y0, p0[1]], [p1[0], y0, p1[1]], [p1[0], y1 + mToU(0.72), p1[1]], [p0[0], y0 + mToU(0.72), p0[1]]], MAT.greyTuff!, 0.88);
  }
  // Vertical dressed tuff cheek walls closing the west passage cut ends (north/south cheeks are closed by tunnel walls).
  for (const edgeIdx of [15, 16]) {
    const [ang] = bayAngles(edgeIdx % bays, bays);
    const p0 = f.ringAt(0, ang), p1 = f.ringAt(7.05, ang);
    m.face([[p0[0], f.arenaY, p0[1]], [p1[0], f.arenaY, p1[1]], [p1[0], f.arenaY + mToU(4.85), p1[1]], [p0[0], f.arenaY + mToU(2.18), p0[1]]], MAT.greyTuff!, 0.82);
  }
}

/** Upper gallery boxes (summa crypta / women's loggias, P-LOD space-5..84), outer parapet & velarium masts. */
function drawSummaGalleryAndVelarium(m: CitySolids, f: AmphitheatreFrame): void {
  const { bays } = P;
  const rInner = 29.8; // top of 18th summa cavea row
  const rBoxBack = 31.65; // rear of upper boxes (P-LOD space-85 inner edge)
  const rWallOut = 32.35; // outer face of upper parapet wall (P-LOD space-85 r0: 131.5 x 99.8 m)
  const yFloor = f.arenaY + mToU(14.38); // ~9.0 m above Piazzale
  const yBreast = yFloor + mToU(1.05);
  const ySpring = yFloor + mToU(2.25);
  const yParapetTop = f.extY + mToU(P.summaParapetTopAboveExtM); // ~11.9 m above Piazzale
  const yWalkExt = f.extY + mToU(P.lowerWallHeightM); // +8.6 m external terrace / stair landing level

  for (let i = 0; i < bays; i++) {
    const [a0, mid, a1] = bayAngles(i, bays);
    const outN = f.normalAt(mid), inLight = bayLight([-outN[0], -outN[1]]), outLight = bayLight(outN);
    const i0 = f.ringAt(rInner, a0), i1 = f.ringAt(rInner, a1);
    const b0 = f.ringAt(rBoxBack, a0), b1 = f.ringAt(rBoxBack, a1);
    const o0 = f.ringAt(rWallOut, a0), o1 = f.ringAt(rWallOut, a1);

    // Box floor slab + low front breast parapet + radial partition wall separating adjacent boxes.
    flatBand(m, i0, i1, b0, b1, yFloor, MAT.sarno!, 0.92);
    quad(m, i0, i1, yFloor, yBreast, MAT.plasterCream!, inLight);
    quad(m, i0, b0, yFloor, yParapetTop - mToU(0.35), MAT.incertum!, 0.78);
    // Arched lintel header across the front of each box (attested in the AD 59 Riot fresco, Mau 1899).
    const aL = a0 + (a1 - a0) * 0.14, aR = a1 - (a1 - a0) * 0.14;
    const iL = f.ringAt(rInner, aL), iR = f.ringAt(rInner, aR);
    quad(m, i0, iL, yBreast, ySpring, MAT.greyTuff!, inLight * 0.92);
    quad(m, iR, i1, yBreast, ySpring, MAT.greyTuff!, inLight * 0.92);
    quad(m, i0, i1, ySpring, yParapetTop - mToU(0.25), MAT.plasterCream!, inLight * 0.96);
    // Gallery roof deck bridging from box front to outer parapet wall.
    flatBand(m, i0, i1, o0, o1, yParapetTop - mToU(0.25), MAT.incertum!, 0.9);

    // Rear parapet wall rising from the outer ambulatory terrace (+8.6 m) to +11.9 m,
    // pierced every 3rd bay by tall arched entrance doors from the outer walkway (ref-cavea-2.jpg).
    const hasDoor = i % 3 === 1;
    if (hasDoor) {
      const dL = a0 + (a1 - a0) * 0.34, dR = a1 - (a1 - a0) * 0.34;
      const bL = f.ringAt(rBoxBack, dL), bR = f.ringAt(rBoxBack, dR);
      const oL = f.ringAt(rWallOut, dL), oR = f.ringAt(rWallOut, dR);
      const yDoorTop = yFloor + mToU(2.15);
      quad(m, b0, bL, yFloor, yParapetTop, MAT.incertum!, inLight * 0.88);
      quad(m, bR, b1, yFloor, yParapetTop, MAT.incertum!, inLight * 0.88);
      quad(m, bL, bR, yDoorTop, yParapetTop, MAT.greyTuff!, inLight * 0.92);
      quad(m, o0, oL, yWalkExt, yParapetTop, MAT.incertum!, outLight);
      quad(m, oR, o1, yWalkExt, yParapetTop, MAT.incertum!, outLight);
      quad(m, oL, oR, yDoorTop, yParapetTop, MAT.greyTuff!, outLight);
      // Door jamb cheeks connecting outer ambulatory through into box.
      quad(m, bL, oL, yWalkExt, yDoorTop, MAT.greyTuffDark!, 0.72);
      quad(m, oR, bR, yWalkExt, yDoorTop, MAT.greyTuffDark!, 0.72);
    } else {
      quad(m, b0, b1, yFloor, yParapetTop, MAT.incertum!, inLight * 0.88);
      quad(m, o0, o1, yWalkExt, yParapetTop, MAT.incertum!, outLight);
    }
    // Sarno limestone coping along the crest of the upper parapet wall.
    flatBand(m, b0, b1, o0, o1, yParapetTop, MAT.sarno!, 0.98);

    // Perforated Sarno stone velarium mast corbel sockets (attested in situ, ref-cavea-2.jpg)
    // and reconstructed slender timber velarium masts on alternating bays (AD 59 Riot fresco).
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
  // Lower praecinctio + balteus (between ima and media cavea, with arched crypta vomitoria every 5 bays).
  drawPraecinctio(m, f, 5.4, 6.65, 7.0, 3.88, 4.9, 5);
  // Upper praecinctio + balteus (between media and summa cavea).
  drawPraecinctio(m, f, 16.6, 17.75, 18.1, 8.86, 9.7, 0);
  drawSummaGalleryAndVelarium(m, f);
}
