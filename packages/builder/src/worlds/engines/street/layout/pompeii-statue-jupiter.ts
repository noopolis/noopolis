// Enthroned colossal cult statue of Jupiter for the Pompeii Capitolium (VII.8.1).
// Evidence: colossal acrolithic white marble heads MANN 6266 (imperial replacement, ~0.80 m) and MANN 6260 (c. 80 BC
// older head stored beneath the base), reworked colossal marble torso block in Naples, raised triple-bay cella base
// axial to the Forum (park guide p. 87; Mau 1899 chs. IV, VIII, XXVI; Pompeii in Pictures VII.8.1).
// Interpretation: enthroned pose, bare heroic V-tapered chest, himation wrapped over seated thighs/knees and left
// shoulder, raised left hand with gilded bronze sceptre, relaxed right hand on armrest/thigh, architectural throne and
// footstool, and Otricoli-type leonine mane and unified beard after Zeus of Otricoli and Jupiter Verospi (Vatican 671).
import type { Material } from "../../../shared/layout/index.ts";
import { ball, block, limb, sculptRings, sculptTube, type StatueSink, type V3 } from "./pompeii-statue-geometry.ts";
import type { Paints } from "./pompeii-statue-figures.ts";
import { drawJupiterHead } from "./pompeii-statue-jupiter-head.ts";

export type StatueDetail = "close" | "far";

export interface JupiterOptions {
  detail?: StatueDetail;
  /** Whether to draw the reconstructed gilded bronze sceptre in the raised left hand (default true). */
  sceptre?: boolean;
}

const pt = (u: number, x: number, y: number, z: number): V3 => [x * u, y * u, z * u];
const st = (u: number, x: number, y: number, z: number, rx: number, ry = rx): readonly [number, number, number, number, number] =>
  [x * u, y * u, z * u, rx * u, ry * u];

/** Architectural throne (thronus) and moulded footstool (suppedaneum) scaled by u = H / 3.0. */
function throne(s: StatueSink, u: number, stone: Material, trim: Material, close: boolean): void {
  // Footstool (suppedaneum): moulded plinth ahead of the throne for the seated feet.
  block(s, .28 * u, 0, -.54 * u, .64 * u, .05 * u, 1.08 * u, stone, .92);
  block(s, .32 * u, .05 * u, -.50 * u, .56 * u, .09 * u, 1.00 * u, stone, .96);
  block(s, .29 * u, .14 * u, -.53 * u, .62 * u, .04 * u, 1.06 * u, stone, 1.04);

  // Seat base and four architectural legs (turned balusters in close detail, tapered blocks in far).
  block(s, -.68 * u, 0, -.76 * u, 1.02 * u, .08 * u, 1.52 * u, stone, .9);
  for (const lx of [-.56, .24]) for (const lz of [-.64, .64]) {
    if (close) {
      sculptTube(s, [
        st(u, lx, .08, lz, .102), st(u, lx, .18, lz, .074), st(u, lx, .38, lz, .094),
        st(u, lx, .58, lz, .070), st(u, lx, .74, lz, .090), st(u, lx, .84, lz, .102),
      ], stone, 6, false, false, .95);
    } else {
      limb(s, pt(u, lx, .08, lz), pt(u, lx, .84, lz), .09 * u, .09 * u, stone, 6);
    }
  }
  // Recessed throne box, gilded trim rail, and seat cushion.
  block(s, -.58 * u, .16 * u, -.60 * u, .84 * u, .66 * u, 1.20 * u, stone, .86);
  block(s, -.66 * u, .82 * u, -.74 * u, 1.00 * u, .08 * u, 1.48 * u, stone, 1.0);
  if (close) {
    block(s, .33 * u, .84 * u, -.62 * u, .03 * u, .04 * u, 1.24 * u, trim, 1.05);
    ball(s, pt(u, -.16, .94, 0), .44 * u, .09 * u, .64 * u, trim, 10);
  } else {
    block(s, -.56 * u, .90 * u, -.62 * u, .82 * u, .10 * u, 1.24 * u, trim, 1.0);
  }

  // Armrests with turned front supports and carved finials.
  for (const side of [-1, 1] as const) {
    const az = side * .66;
    if (close) {
      sculptTube(s, [
        st(u, .22, .90, az, .060), st(u, .22, 1.14, az, .046), st(u, .22, 1.38, az, .058),
      ], stone, 6, false, false, .96);
    } else {
      limb(s, pt(u, .22, .90, az), pt(u, .22, 1.38, az), .055 * u, .055 * u, stone, 5);
    }
    block(s, -.62 * u, 1.36 * u, (az - .07) * u, .94 * u, .09 * u, .14 * u, stone, 1.0);
    if (close) ball(s, pt(u, .34, 1.405, az), .068 * u, .062 * u, .072 * u, trim, 8);
  }

  // High architectural backrest: framed stiles, recessed panel, cornice rail below head crown.
  block(s, -.66 * u, .90 * u, -.72 * u, .12 * u, 1.62 * u, 1.44 * u, stone, .88);
  if (close) {
    for (const side of [-1, 1] as const) {
      block(s, -.68 * u, .90 * u, (side * .64 - .09) * u, .16 * u, 1.66 * u, .18 * u, stone, .96);
      ball(s, pt(u, -.60, 2.60, side * .64), .085 * u, .078 * u, .085 * u, trim, 8);
    }
    block(s, -.70 * u, 2.50 * u, -.76 * u, .20 * u, .11 * u, 1.52 * u, stone, 1.02);
    block(s, -.55 * u, 2.46 * u, -.58 * u, .03 * u, .04 * u, 1.16 * u, trim, 1.04);
  } else {
    block(s, -.69 * u, 2.50 * u, -.75 * u, .18 * u, .10 * u, 1.50 * u, stone, 1.0);
  }
}

/**
 * Classical heroic V-tapered male torso: flatter ribcage/abdomen, crisp pectoral shelf, sternum furrow,
 * costal arch, abdominal planes, oblique flank swell, broad deltoid shoulders and smooth trapezius/clavicles.
 */
function torso(s: StatueSink, u: number, flesh: Material, close: boolean): void {
  const sides = close ? 18 : 8;
  // [y, rxFront, rxBack, rz, cx, pec, stern, ab, backDip]
  const allLevels: readonly (readonly [number, number, number, number, number, number, number, number, number])[] = [
    [1.18, .205, .195, .315, -.11, .000, .006, .016, .016],
    [1.30, .198, .188, .295, -.10, .000, .012, .022, .022],
    [1.44, .202, .190, .302, -.09, .000, .015, .026, .026],
    [1.58, .212, .196, .332, -.08, .006, .018, .020, .028],
    [1.72, .225, .204, .378, -.07, .022, .022, .008, .030],
    [1.84, .236, .210, .426, -.06, .062, .034, .000, .032],
    [1.96, .244, .214, .468, -.06, .072, .038, .000, .028],
    [2.07, .234, .206, .486, -.06, .046, .026, .000, .022],
    [2.16, .206, .192, .455, -.07, .014, .014, .000, .016],
    [2.23, .168, .166, .315, -.07, .000, .006, .000, .008],
    [2.30, .148, .150, .195, -.06, .000, .000, .000, .000],
  ];
  const levels = close ? allLevels : [allLevels[0]!, allLevels[3]!, allLevels[6]!, allLevels[10]!];
  const rings: V3[][] = [];
  const ao: number[][] = [];
  for (let lIdx = 0; lIdx < levels.length; lIdx++) {
    const [y, rxf, rxb, rz, cx, pec, stern, ab, back] = levels[lIdx]!;
    const r: V3[] = [];
    const aRow: number[] = [];
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      let rx = ca >= 0 ? rxf : rxb;
      let vAo = 1.0;
      if (close && ca > 0) {
        // Bilateral pectoral swells peaking around +-40 deg from front centre with clear central sternum dip.
        const pecLobe = Math.pow(Math.max(0, Math.sin(Math.abs(a) * 1.85)), 1.7) * ca;
        const abLobe = Math.pow(Math.max(0, Math.sin(Math.abs(a) * 2.5)), 2) * ca * (Math.abs(a) < .85 ? 1 : 0);
        const lineaAlba = Math.exp(-a * a * 24) * stern;
        const flat = -.014 * Math.pow(ca, 3);
        rx += pec * 1.18 * pecLobe + ab * 1.15 * abLobe - lineaAlba * 1.15 + flat;
        // Sculptural AO: sub-pectoral shadow crease, sternum furrow, abdominal midline & costal arch.
        const underPec = lIdx === 4 ? .16 * pecLobe : 0;
        const sternShadow = Math.exp(-a * a * 26) * (stern > .012 ? .18 : .08);
        const pecHi = pec > .04 ? .06 * pecLobe : 0;
        vAo = 1 + pecHi - underPec - sternShadow;
      } else if (close && ca < -.35) {
        rx -= back * Math.pow(Math.max(0, -ca), 3);
        vAo = 1 - .14 * Math.pow(Math.max(0, -ca), 2);
      }
      r.push([(cx + ca * rx) * u, y * u, (-sa * rz) * u]);
      aRow.push(Math.max(.72, Math.min(1.08, vAo)));
    }
    rings.push(r);
    ao.push(aRow);
  }
  sculptRings(s, rings, flesh, true, true, 1.0, close ? ao : undefined);
  // Subtle sculpted clavicles embedded smoothly along the collarbone ridge into the shoulders.
  if (close) {
    for (const side of [-1, 1] as const) {
      sculptTube(s, [
        st(u, .02, 2.18, side * .045, .020, .016),
        st(u, .01, 2.185, side * .20, .024, .018),
        st(u, -.05, 2.15, side * .38, .042, .036),
      ], flesh, 8, false, true, 1.0);
    }
  }
}

/** Sculpted hand: palm, thumb and four curved fingers gripping a sceptre (left) or resting naturally (right). */
function hand(s: StatueSink, u: number, wrist: V3, side: -1 | 1, grip: boolean, flesh: Material, close: boolean): void {
  const [wx, wy, wz] = wrist;
  if (!close) {
    ball(s, [wx + .05 * u, wy + (grip ? .03 : -.02) * u, wz], .055 * u, .042 * u, .05 * u, flesh, 6);
    return;
  }
  if (grip) {
    const px = wx + .02 * u, py = wy + .02 * u, pz = wz;
    ball(s, [px, py, pz], .056 * u, .060 * u, .046 * u, flesh, 8);
    sculptTube(s, [
      [px + .02 * u, py + .042 * u, pz + .022 * u, .024 * u],
      [px + .074 * u, py + .052 * u, pz + .010 * u, .020 * u],
      [px + .064 * u, py + .035 * u, pz - .030 * u, .016 * u],
    ], flesh, 6, false, true, 1.02);
    for (let f = 0; f < 4; f++) {
      const fy = py + (.040 - f * .026) * u;
      sculptTube(s, [
        [px + .02 * u, fy, pz - .032 * u, .017 * u],
        [px + .082 * u, fy, pz - .026 * u, .016 * u],
        [px + .092 * u, fy - .005 * u, pz + .016 * u, .015 * u],
        [px + .052 * u, fy - .008 * u, pz + .032 * u, .013 * u],
      ], flesh, 6, false, true, .99);
    }
    return;
  }
  const px = wx + .055 * u, py = wy - .014 * u, pz = wz - side * .01 * u;
  ball(s, [px, py, pz], .068 * u, .036 * u, .060 * u, flesh, 8);
  sculptTube(s, [
    [px - .01 * u, py, pz - .046 * u, .022 * u],
    [px + .048 * u, py - .016 * u, pz - .070 * u, .018 * u],
    [px + .092 * u, py - .036 * u, pz - .062 * u, .015 * u],
  ], flesh, 6, false, true, 1.02);
  const lens = [.102, .112, .104, .084];
  for (let f = 0; f < 4; f++) {
    const fz = pz + (-.038 + f * .025) * u, len = lens[f]! * u;
    sculptTube(s, [
      [px + .044 * u, py + .004 * u, fz, .016 * u],
      [px + .044 * u + len * .55, py - .016 * u, fz, .014 * u],
      [px + .044 * u + len, py - .058 * u, fz, .012 * u],
    ], flesh, 6, false, true, 1.0);
  }
}

/**
 * Anatomically contoured arms (seamless deltoid teardrop -> biceps/triceps -> elbow joint -> brachioradialis forearm ->
 * oval wrist) and optional gilded bronze sceptre in the raised left hand.
 */
function armsAndSceptre(s: StatueSink, u: number, p: Paints, close: boolean, withSceptre: boolean): void {
  const seg = close ? 10 : 6;
  // Left arm (z < 0): raised heroically to hold the tall royal sceptre.
  const lWrist = pt(u, .34, 2.24, -.64);
  if (close) {
    sculptTube(s, [
      st(u, -.08, 2.04, -.30, .148, .128),
      st(u, -.07, 2.06, -.44, .150, .130),
      st(u, -.03, 1.97, -.55, .128, .112),
      st(u, .03, 1.86, -.63, .106, .096),
      st(u, .11, 1.82, -.68, .098, .092),
      st(u, .17, 1.90, -.68, .106, .092),
      st(u, .24, 2.04, -.66, .094, .080),
      st(u, .30, 2.16, -.65, .074, .064),
      st(u, .34, 2.24, -.64, .062, .054),
    ], p.flesh, seg, true, true, 1.0);
  } else {
    limb(s, pt(u, -.06, 2.08, -.44), pt(u, .10, 1.82, -.68), .13 * u, .095 * u, p.flesh, seg);
    limb(s, pt(u, .10, 1.82, -.68), lWrist, .095 * u, .065 * u, p.flesh, seg);
  }
  hand(s, u, lWrist, -1, withSceptre, p.flesh, close);

  // Right arm (z > 0): muscular deltoid/biceps descending smoothly over the throne armrest, forearm angled to right knee.
  const rWrist = pt(u, .40, 1.46, .52);
  if (close) {
    sculptTube(s, [
      st(u, -.08, 2.04, .30, .148, .128),
      st(u, -.07, 2.06, .43, .150, .130),
      st(u, -.06, 1.95, .52, .132, .114),
      st(u, -.04, 1.78, .58, .112, .098),
      st(u, .01, 1.62, .61, .098, .092),
      st(u, .10, 1.56, .59, .104, .090),
      st(u, .22, 1.52, .56, .092, .078),
      st(u, .32, 1.48, .54, .074, .062),
      st(u, .40, 1.46, .52, .062, .054),
    ], p.flesh, seg, true, true, 1.0);
  } else {
    limb(s, pt(u, -.06, 2.08, .44), pt(u, .00, 1.62, .61), .13 * u, .095 * u, p.flesh, seg);
    limb(s, pt(u, .00, 1.62, .61), rWrist, .095 * u, .065 * u, p.flesh, seg);
  }
  hand(s, u, rWrist, 1, false, p.flesh, close);

  if (withSceptre) {
    const sx = .40, sz = -.64;
    limb(s, pt(u, sx, .04, sz), pt(u, sx, 2.86, sz), .024 * u, .020 * u, p.metal, close ? 8 : 5);
    if (close) {
      ball(s, pt(u, sx, 2.88, sz), .044 * u, .030 * u, .044 * u, p.metal, 6);
      ball(s, pt(u, sx, 2.95, sz), .034 * u, .052 * u, .034 * u, p.metal, 6);
    } else {
      limb(s, pt(u, sx, 2.86, sz), pt(u, sx, 2.98, sz), .04 * u, .018 * u, p.metal, 5);
    }
  }
}

/** Seated ankles and sandalled bare marble feet emerging below the himation hem in slight contrapposto. */
function legsAndFeet(s: StatueSink, u: number, p: Paints, close: boolean): void {
  if (close) {
    sculptTube(s, [st(u, .58, .38, .28, .078, .072), st(u, .60, .24, .28, .066, .062)], p.flesh, 10, false, true, .96);
    sculptTube(s, [st(u, .40, .38, -.26, .078, .072), st(u, .36, .24, -.26, .066, .062)], p.flesh, 10, false, true, .94);
  }
  for (const [fx, fz] of [[.60, .28], [.36, -.26]] as const) {
    if (!close) {
      block(s, (fx - .05) * u, .18 * u, (fz - .08) * u, .32 * u, .09 * u, .16 * u, p.flesh, 1.0);
      continue;
    }
    block(s, (fx - .07) * u, .18 * u, (fz - .085) * u, .35 * u, .028 * u, .17 * u, p.hair, .85);
    sculptTube(s, [
      st(u, fx - .04, .24, fz, .062, .065),
      st(u, fx + .10, .24, fz, .060, .072),
      st(u, fx + .22, .225, fz, .042, .074),
    ], p.flesh, 8, true, true, 1.0);
    for (let t = 0; t < 5; t++) {
      const tz = fz + (-.052 + t * .026);
      const tx = fx + .25 - Math.abs(t - 1) * .008;
      ball(s, pt(u, tx, .222, tz), .024 * u, .018 * u, .014 * u, p.flesh, 5);
    }
    sculptTube(s, [
      st(u, fx + .02, .205, fz - .075, .012),
      st(u, fx + .08, .285, fz, .013),
      st(u, fx + .02, .205, fz + .075, .012),
    ], p.metal, 5, false, false, 1.02);
  }
}

/**
 * Sculpted himation drapery: two distinct seated thighs/knees (right knee advanced), catenary U-folds hanging
 * between the knees, diagonal tension pleats, organic wavy hem, soft pleated waist roll, and layered left-shoulder mantle.
 */
function drapery(s: StatueSink, u: number, p: Paints, close: boolean): void {
  const sides = close ? 22 : 10;
  // [y, xFront, xBack, rz, foldAmp, kneeSep, hemWave]
  const allTiers: readonly (readonly [number, number, number, number, number, number, number])[] = [
    [.30, .62, -.34, .47, .042, .22, .024],
    [.46, .66, -.36, .48, .046, .24, .014],
    [.64, .70, -.38, .49, .048, .24, .008],
    [.84, .75, -.42, .50, .044, .23, .004],
    [1.00, .74, -.45, .50, .036, .18, .000],
    [1.12, .56, -.44, .48, .026, .10, .000],
    [1.22, .34, -.40, .42, .018, .03, .000],
    [1.30, .22, -.34, .36, .012, .00, .000],
  ];
  const tiers = close ? allTiers : [allTiers[0]!, allTiers[3]!, allTiers[7]!];
  const rings: V3[][] = [];
  const ao: number[][] = [];
  for (let tIdx = 0; tIdx < tiers.length; tIdx++) {
    const [y, xf, xb, rz, fAmp, kSep, hWave] = tiers[tIdx]!;
    const r: V3[] = [];
    const aRow: number[] = [];
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const rightKnee = ca > 0 ? Math.exp(-Math.pow(a + .56, 2) * 5.2) * .14 : 0;
      const leftKnee = ca > 0 ? Math.exp(-Math.pow(a - .56, 2) * 5.2) * .08 : 0;
      const centerValley = ca > 0 ? Math.exp(-a * a * 8.5) * kSep : 0;
      const phase = tIdx * .30 * (sa < 0 ? 1 : -.6);
      const foldWave = Math.sin(a * 11 + phase) * .68 + Math.sin(a * 5 - phase) * .32;
      const frontWeight = .35 + .65 * Math.max(0, ca);
      const ridge = close && ca > -.35 ? foldWave * fAmp * 1.28 * frontWeight : 0;
      const x = (ca >= 0 ? xf * ca + rightKnee + leftKnee - centerValley : xb * (-ca)) + ridge * Math.max(0, ca);
      const z = -sa * (rz + (close ? Math.cos(a * 7 + phase) * .018 : 0));
      const dy = close ? Math.sin(a * 9) * hWave * Math.max(0, ca) : 0;
      r.push([x * u, (y + dy) * u, z * u]);
      const valleyAo = close
        ? 1 + foldWave * .22 * Math.max(0, ca) - centerValley * 1.15 + (rightKnee + leftKnee) * .55 - (tIdx === 0 ? .12 : 0)
        : 1;
      aRow.push(Math.max(.58, Math.min(1.12, valleyAo)));
    }
    rings.push(r);
    ao.push(aRow);
  }
  sculptRings(s, rings, p.cloth, false, true, .98, close ? ao : undefined);

  // Carved catenary U-folds sweeping between the seated knees across the shins for tactile classical relief.
  if (close) {
    for (const [yKnee, yDip, rad, sh] of [[.94, .76, .034, 1.06], [.78, .56, .030, 1.02]] as const) {
      sculptTube(s, [
        st(u, .68, yKnee, .32, rad * .85),
        st(u, .64, (yKnee + yDip) * .5, .15, rad),
        st(u, .54, yDip, .00, rad * 1.05),
        st(u, .60, (yKnee + yDip) * .5, -.16, rad * .95),
        st(u, .62, yKnee - .04, -.30, rad * .80),
      ], p.cloth, 6, false, false, sh);
    }
  }

  // Soft multi-pleat waist overfold (balteus) hugging the lower abdomen and hips (not a detached pipe).
  for (const [dy, dx, rad, sh] of [[0, 0, .054, 1.03], [-.055, .022, .044, .95]] as const) {
    sculptTube(s, [
      st(u, -.26, 1.30 + dy, .36, rad * .85, rad * .80),
      st(u, .08 + dx, 1.24 + dy, .34, rad, rad * .88),
      st(u, .22 + dx, 1.18 + dy, .00, rad * 1.08, rad * .90),
      st(u, .10 + dx, 1.25 + dy, -.34, rad * 1.02, rad * .90),
      st(u, -.24, 1.32 + dy, -.37, rad * .88, rad * .82),
    ], p.cloth, close ? 8 : 6, true, true, sh);
    if (!close) break;
  }

  // Layered draped mantle sweeping across the back and folding softly over the left shoulder (2 overlapping pleats).
  const shoulderPleats = close
    ? [[0, 0, .062, .078, 1.01], [.035, -.055, .048, .062, .93]] as const
    : [[0, 0, .072, .088, 1.0]] as const;
  for (const [dx, dz, ru, rv, sh] of shoulderPleats) {
    sculptTube(s, [
      st(u, -.24 + dx, 1.30, -.34 + dz, ru * .95, rv),
      st(u, -.24 + dx, 1.76, -.36 + dz, ru * 1.02, rv * 1.05),
      st(u, -.08 + dx, 2.18, -.32 + dz, ru * 1.05, rv * 1.12),
      st(u, .09 + dx, 2.14, -.32 + dz, ru * .92, rv * 1.02),
      st(u, .14 + dx, 1.82, -.36 + dz, ru * .82, rv * .92),
      st(u, .08 + dx, 1.44, -.38 + dz, ru * .78, rv * .86),
    ], p.cloth, close ? 8 : 6, true, true, sh);
  }
  if (close) {
    // Gilded mantle border tracing the soft waist overfold.
    sculptTube(s, [
      st(u, .12, 1.21, .34, .014), st(u, .27, 1.15, .00, .014), st(u, .14, 1.22, -.34, .014),
    ], p.metal, 6, false, false, 1.05);
  }
}

/**
 * Draw the enthroned Capitolium Jupiter sculpture at height H (default 3.0 m), with throne foot at y = 0, facing +x.
 * Supports `detail: "close"` (smooth-shaded anatomical head, beard, torso, arms, hands, drapery, throne) and `detail: "far"`.
 */
export function drawJupiterSculpture(s: StatueSink, H: number, p: Paints, opts: JupiterOptions = {}): void {
  const u = H / 3.0;
  const close = (opts.detail ?? "close") === "close";
  const withSceptre = opts.sceptre ?? true;
  throne(s, u, p.trim, p.metal, close);
  legsAndFeet(s, u, p, close);
  drapery(s, u, p, close);
  torso(s, u, p.flesh, close);
  armsAndSceptre(s, u, p, close, withSceptre);
  drawJupiterHead(s, u, p, close);
}
