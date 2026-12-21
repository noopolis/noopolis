// Enthroned colossal cult statue of Jupiter for the Pompeii Capitolium (VII.8.1).
// Evidence: colossal acrolithic white marble heads MANN 6266 (imperial replacement) and MANN 6260 (c. 80 BC older head
// stored beneath the base), reworked colossal marble torso block in Naples, raised triple-bay cella base axial to the
// Forum (park guide p. 87; Mau 1899 chs. IV, VIII, XXVI; Pompeii in Pictures VII.8.1).
// Interpretation: enthroned pose, bare heroic chest, himation wrapped over lap and left shoulder, raised left hand with
// gilded bronze sceptre, relaxed right hand on the armrest/thigh, architectural throne and footstool, and Otricoli-type
// leonine hair and beard, reconstructed after the Zeus of Otricoli (Vatican) and Jupiter Verospi (Vatican Inv. 671)
// analogues of the Capitoline Jupiter tradition.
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
        st(u, lx, .08, lz, .105), st(u, lx, .18, lz, .078), st(u, lx, .38, lz, .095),
        st(u, lx, .58, lz, .072), st(u, lx, .74, lz, .092), st(u, lx, .84, lz, .105),
      ], stone, 8, false, false, .94);
    } else {
      limb(s, pt(u, lx, .08, lz), pt(u, lx, .84, lz), .09 * u, .09 * u, stone, 6);
    }
  }
  // Recessed throne box, gilded trim rail, and padded seat cushion.
  block(s, -.58 * u, .16 * u, -.60 * u, .84 * u, .66 * u, 1.20 * u, stone, .86);
  block(s, -.66 * u, .82 * u, -.74 * u, 1.00 * u, .08 * u, 1.48 * u, stone, 1.0);
  if (close) {
    block(s, .33 * u, .84 * u, -.62 * u, .03 * u, .04 * u, 1.24 * u, trim, 1.05);
    ball(s, pt(u, -.16, .95, 0), .44 * u, .10 * u, .64 * u, trim, 12);
  } else {
    block(s, -.56 * u, .90 * u, -.62 * u, .82 * u, .10 * u, 1.24 * u, trim, 1.0);
  }

  // Armrests with front supports and finials.
  for (const side of [-1, 1] as const) {
    const az = side * .66;
    if (close) {
      sculptTube(s, [
        st(u, .22, .90, az, .062), st(u, .22, 1.14, az, .048), st(u, .22, 1.38, az, .060),
      ], stone, 8, false, false, .96);
    } else {
      limb(s, pt(u, .22, .90, az), pt(u, .22, 1.38, az), .055 * u, .055 * u, stone, 5);
    }
    block(s, -.62 * u, 1.36 * u, (az - .07) * u, .94 * u, .09 * u, .14 * u, stone, 1.0);
    if (close) ball(s, pt(u, .34, 1.405, az), .07 * u, .065 * u, .075 * u, trim, 8);
  }

  // High architectural backrest: framed stiles, recessed panel, cornice rail below head crown.
  block(s, -.66 * u, .90 * u, -.72 * u, .12 * u, 1.62 * u, 1.44 * u, stone, .88);
  if (close) {
    for (const side of [-1, 1] as const) {
      block(s, -.68 * u, .90 * u, (side * .64 - .09) * u, .16 * u, 1.66 * u, .18 * u, stone, .96);
      ball(s, pt(u, -.60, 2.60, side * .64), .09 * u, .08 * u, .09 * u, trim, 8);
    }
    block(s, -.70 * u, 2.50 * u, -.76 * u, .20 * u, .11 * u, 1.52 * u, stone, 1.02);
    block(s, -.55 * u, 2.46 * u, -.58 * u, .03 * u, .04 * u, 1.16 * u, trim, 1.04);
  } else {
    block(s, -.69 * u, 2.50 * u, -.75 * u, .18 * u, .10 * u, 1.50 * u, stone, 1.0);
  }
}

/** Anatomically sculpted heroic torso with pectoral relief, sternum furrow, ribcage taper and dorsal groove. */
function torso(s: StatueSink, u: number, flesh: Material, close: boolean): void {
  const sides = close ? 16 : 8;
  // [y, rxFront, rxBack, rz, cx, pecBoost, sternumDip, backDip]
  const allLevels: readonly (readonly [number, number, number, number, number, number, number, number])[] = [
    [1.18, .25, .24, .34, -.12, .00, .00, .01],
    [1.38, .26, .24, .34, -.10, .01, .01, .02],
    [1.60, .28, .25, .37, -.08, .02, .015, .025],
    [1.82, .31, .26, .42, -.06, .048, .028, .03],
    [2.02, .32, .26, .46, -.06, .062, .032, .025],
    [2.18, .26, .24, .47, -.07, .02, .015, .015],
    [2.30, .17, .17, .24, -.07, .00, .00, .00],
  ];
  const levels = close ? allLevels : [allLevels[0]!, allLevels[2]!, allLevels[4]!, allLevels[6]!];
  const rings: V3[][] = levels.map(([y, rxf, rxb, rz, cx, pec, stern, back]) =>
    Array.from({ length: sides }, (_, i): V3 => {
      const a = (i / sides) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a); // ca > 0 is front (+x), sa > 0 is left (-z)
      let rx = ca >= 0 ? rxf : rxb;
      if (close && ca > 0) {
        // Bilateral pectoral swells peaking around +-38 deg from front centre, dipping at sternum (a = 0).
        const lobe = Math.pow(Math.max(0, Math.sin(Math.abs(a) * 1.9)), 2) * ca;
        const centerDip = Math.exp(-a * a * 18) * stern;
        rx += pec * lobe - centerDip;
      } else if (close && ca < -.4) {
        const backCenter = Math.pow(Math.max(0, -ca), 4);
        rx -= back * backCenter;
      }
      return [(cx + ca * rx) * u, y * u, (-sa * rz) * u];
    }),
  );
  sculptRings(s, rings, flesh, true, true, 1.0);
  // Clavicle ridge and trapezius slope from shoulders to neck.
  if (close) {
    for (const side of [-1, 1] as const) {
      sculptTube(s, [
        st(u, -.05, 2.24, side * .06, .042, .034),
        st(u, -.04, 2.22, side * .24, .048, .038),
        st(u, -.07, 2.18, side * .42, .075, .065),
      ], flesh, 8, false, true, 1.03);
    }
  }
}

/** Sculpted hand: palm, thumb and four curved fingers gripping a sceptre (left) or resting open (right). */
function hand(s: StatueSink, u: number, wrist: V3, side: -1 | 1, grip: boolean, flesh: Material, close: boolean): void {
  const [wx, wy, wz] = wrist;
  if (!close) {
    ball(s, [wx + .05 * u, wy + (grip ? .03 : -.02) * u, wz], .055 * u, .042 * u, .05 * u, flesh, 6);
    return;
  }
  if (grip) {
    // Left hand raised around the vertical sceptre shaft at (wx + .04u, wz).
    const px = wx + .02 * u, py = wy + .02 * u, pz = wz;
    ball(s, [px, py, pz], .052 * u, .056 * u, .042 * u, flesh, 8);
    // Thumb wrapping forward and inward around the shaft.
    sculptTube(s, [
      [px + .02 * u, py + .04 * u, pz + .02 * u, .022 * u],
      [px + .07 * u, py + .05 * u, pz + .01 * u, .019 * u],
      [px + .06 * u, py + .035 * u, pz - .03 * u, .016 * u],
    ], flesh, 6, false, true, 1.02);
    // Four curled fingers gripping the shaft from the outside.
    for (let f = 0; f < 4; f++) {
      const fy = py + (.038 - f * .025) * u;
      sculptTube(s, [
        [px + .02 * u, fy, pz - .03 * u, .016 * u],
        [px + .08 * u, fy, pz - .025 * u, .015 * u],
        [px + .09 * u, fy - .005 * u, pz + .015 * u, .014 * u],
        [px + .05 * u, fy - .008 * u, pz + .03 * u, .012 * u],
      ], flesh, 5, false, true, .98);
    }
    return;
  }
  // Right hand resting gracefully forward over the right knee/armrest, palm slightly downward.
  const px = wx + .05 * u, py = wy - .015 * u, pz = wz - side * .01 * u;
  ball(s, [px, py, pz], .062 * u, .032 * u, .054 * u, flesh, 8);
  // Thumb angled inward.
  sculptTube(s, [
    [px - .01 * u, py, pz - .042 * u, .02 * u],
    [px + .045 * u, py - .015 * u, pz - .065 * u, .017 * u],
    [px + .085 * u, py - .035 * u, pz - .058 * u, .014 * u],
  ], flesh, 6, false, true, 1.02);
  // Four gently relaxed curved fingers.
  const lens = [.095, .105, .098, .080];
  for (let f = 0; f < 4; f++) {
    const fz = pz + (-.034 + f * .023) * u, len = lens[f]! * u;
    sculptTube(s, [
      [px + .04 * u, py + .005 * u, fz, .015 * u],
      [px + .04 * u + len * .55, py - .015 * u, fz, .013 * u],
      [px + .04 * u + len, py - .055 * u, fz, .011 * u],
    ], flesh, 5, false, true, 1.0);
  }
}

/** Arms (deltoids, biceps, forearms, hands) and optional gilded bronze sceptre in the raised left hand. */
function armsAndSceptre(s: StatueSink, u: number, p: Paints, close: boolean, withSceptre: boolean): void {
  const seg = close ? 12 : 5;
  // Sculpted deltoid shoulder caps bridging torso and upper arms seamlessly in close detail.
  if (close) {
    for (const side of [-1, 1] as const) {
      ball(s, pt(u, -.07, 2.13, side * .45), .135 * u, .135 * u, .135 * u, p.flesh, 10);
    }
  }

  // Left arm (z < 0): raised to hold the tall royal sceptre, smooth rounded elbow curve.
  const lWrist = pt(u, .34, 2.24, -.64);
  if (close) {
    sculptTube(s, [
      st(u, -.07, 2.13, -.45, .132, .126),
      st(u, -.01, 1.97, -.57, .112, .105),
      st(u, .05, 1.85, -.65, .098, .094),
      st(u, .11, 1.83, -.68, .095, .092),
      st(u, .19, 1.94, -.67, .092, .086),
      st(u, .28, 2.11, -.65, .078, .072),
      st(u, .34, 2.24, -.64, .062, .058),
    ], p.flesh, seg, true, true, 1.0);
  } else {
    limb(s, pt(u, -.07, 2.13, -.45), pt(u, .09, 1.83, -.68), .12 * u, .09 * u, p.flesh, seg);
    limb(s, pt(u, .09, 1.83, -.68), lWrist, .09 * u, .065 * u, p.flesh, seg);
  }
  hand(s, u, lWrist, -1, withSceptre, p.flesh, close);

  // Right arm (z > 0): lowered naturally over the right armrest/thigh, smooth rounded elbow.
  const rWrist = pt(u, .40, 1.46, .52);
  if (close) {
    sculptTube(s, [
      st(u, -.07, 2.13, .45, .132, .126),
      st(u, -.06, 1.91, .54, .112, .105),
      st(u, -.03, 1.70, .59, .098, .094),
      st(u, .03, 1.60, .60, .094, .090),
      st(u, .16, 1.54, .57, .088, .084),
      st(u, .30, 1.49, .54, .074, .070),
      st(u, .40, 1.46, .52, .062, .058),
    ], p.flesh, seg, true, true, 1.0);
  } else {
    limb(s, pt(u, -.07, 2.13, .45), pt(u, -.01, 1.62, .60), .12 * u, .09 * u, p.flesh, seg);
    limb(s, pt(u, -.01, 1.62, .60), rWrist, .09 * u, .065 * u, p.flesh, seg);
  }
  hand(s, u, rWrist, 1, false, p.flesh, close);

  if (withSceptre) {
    const sx = .40, sz = -.64;
    limb(s, pt(u, sx, .04, sz), pt(u, sx, 2.86, sz), .024 * u, .020 * u, p.metal, close ? 8 : 5);
    if (close) {
      ball(s, pt(u, sx, 2.88, sz), .045 * u, .032 * u, .045 * u, p.metal, 8);
      ball(s, pt(u, sx, 2.95, sz), .036 * u, .052 * u, .036 * u, p.metal, 8);
    } else {
      limb(s, pt(u, sx, 2.86, sz), pt(u, sx, 2.98, sz), .04 * u, .018 * u, p.metal, 5);
    }
  }
}

/** Seated ankles and sandalled bare marble feet emerging below the himation hem in slight contrapposto. */
function legsAndFeet(s: StatueSink, u: number, p: Paints, close: boolean): void {
  if (close) {
    // Lower ankles emerging cleanly from beneath the himation hem (y = 0.34 down to footstool at 0.18).
    sculptTube(s, [st(u, .58, .38, .28, .076, .072), st(u, .60, .24, .28, .066, .062)], p.flesh, 10, false, true, .96);
    sculptTube(s, [st(u, .40, .38, -.26, .076, .072), st(u, .36, .24, -.26, .066, .062)], p.flesh, 10, false, true, .94);
  }
  // Sandalled bare marble feet on the footstool top (y = 0.18 u).
  for (const [fx, fz] of [[.60, .28], [.36, -.26]] as const) {
    if (!close) {
      block(s, (fx - .05) * u, .18 * u, (fz - .08) * u, .32 * u, .09 * u, .16 * u, p.flesh, 1.0);
      continue;
    }
    // Sandal sole.
    block(s, (fx - .07) * u, .18 * u, (fz - .085) * u, .35 * u, .028 * u, .17 * u, p.hair, .85);
    // Foot instep and forefoot.
    sculptTube(s, [
      st(u, fx - .04, .24, fz, .062, .065),
      st(u, fx + .10, .24, fz, .060, .072),
      st(u, fx + .22, .225, fz, .042, .074),
    ], p.flesh, close ? 8 : 6, true, true, 1.0);
    if (close) {
      // Sculpted toes and leather/gilt sandal strap across the instep.
      for (let t = 0; t < 5; t++) {
        const tz = fz + (-.052 + t * .026);
        const tx = fx + .25 - Math.abs(t - 1) * .008;
        ball(s, pt(u, tx, .222, tz), .024 * u, .018 * u, .014 * u, p.flesh, 6);
      }
      sculptTube(s, [
        st(u, fx + .02, .205, fz - .075, .012),
        st(u, fx + .08, .285, fz, .013),
        st(u, fx + .02, .205, fz + .075, .012),
      ], p.metal, 5, false, false, 1.02);
    }
  }
}

/** Sculpted himation drapery: waist roll, rhythmic catenary thigh/shin folds, and diagonal left-shoulder mantle. */
function drapery(s: StatueSink, u: number, p: Paints, close: boolean): void {
  const sides = close ? 24 : 10;
  // Lower himation wrapping completely over both seated thighs and knees and cascading in deep folds above the ankles.
  // [y, xFront, xBack, rz, foldDepth, kneeDip]
  const allTiers: readonly (readonly [number, number, number, number, number, number])[] = [
    [.32, .66, -.36, .48, .036, .14],
    [.56, .70, -.38, .50, .042, .16],
    [.82, .74, -.42, .51, .044, .16],
    [1.05, .72, -.46, .51, .036, .12],
    [1.20, .42, -.44, .46, .024, .04],
    [1.34, .24, -.38, .40, .016, .00],
  ];
  const tiers = close ? allTiers : [allTiers[0]!, allTiers[3]!, allTiers[5]!];
  const rings: V3[][] = tiers.map(([y, xf, xb, rz, fAmp, kDip]) =>
    Array.from({ length: sides }, (_, i): V3 => {
      const a = (i / sides) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a); // ca > 0 front, sa < 0 right (+z)
      // Asymmetric knee relief: right knee (sa < 0) projects slightly further forward than left knee (sa > 0).
      const kneeAsym = ca > 0 ? (sa < 0 ? .065 : -.035) * Math.abs(sa) * ca : 0;
      const valley = ca > 0 ? Math.exp(-a * a * 10) * kDip : 0;
      const ridge = close && ca > -.2 ? Math.sin(a * 9) * fAmp * (.5 + .5 * Math.max(0, ca)) : 0;
      const x = (ca >= 0 ? xf * ca + kneeAsym - valley : xb * (-ca)) + ridge * Math.max(0, ca);
      const z = -sa * (rz + (close ? Math.cos(a * 6) * .014 : 0));
      return [x * u, y * u, z * u];
    }),
  );
  sculptRings(s, rings, p.cloth, false, true, .96);

  // Thick rolled waist overfold (balteus) across the lap and hips.
  sculptTube(s, [
    st(u, -.28, 1.34, .40, .068, .062),
    st(u, .14, 1.28, .39, .076, .066),
    st(u, .28, 1.22, .00, .082, .070),
    st(u, .14, 1.30, -.39, .078, .068),
    st(u, -.28, 1.38, -.41, .070, .064),
  ], p.cloth, close ? 10 : 6, true, true, 1.04);

  // Sweeping diagonal himation fold rising across the back and draping over the left shoulder and upper arm.
  sculptTube(s, [
    st(u, -.26, 1.34, -.36, .090, .105),
    st(u, -.26, 1.78, -.40, .098, .115),
    st(u, -.10, 2.24, -.34, .100, .125),
    st(u, .10, 2.20, -.34, .088, .115),
    st(u, .14, 1.88, -.40, .078, .098),
    st(u, .06, 1.48, -.42, .074, .092),
  ], p.cloth, close ? 10 : 6, true, true, 1.0);
  if (close) {
    // Gilded mantle border hugging the waist overfold cleanly.
    sculptTube(s, [
      st(u, .20, 1.25, .36, .016), st(u, .34, 1.19, .00, .016), st(u, .20, 1.27, -.36, .016),
    ], p.metal, 6, false, false, 1.06);
  }
}

/**
 * Draw the enthroned Capitolium Jupiter sculpture at height H (default 3.0 m), with throne foot at y = 0, facing +x.
 * Supports `detail: "close"` (full anatomical head, hands, hair, beard, drapery folds, architectural throne) and
 * `detail: "far"` (coherent low-poly silhouette for distant views).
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
