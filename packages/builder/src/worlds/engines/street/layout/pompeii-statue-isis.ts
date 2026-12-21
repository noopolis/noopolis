// Sculpted standing Isis statues for the Pompeii Temple of Isis (VIII.7.28):
// 1. Cella cult image (best-guess reconstruction authorized by user, distinct from portico findspot MANN 976):
//    Hellenistic-Roman Isis after Capitoline Museums MC 744 and Campanian Iseum comparanda: contrapposto draped
//    chiton, fringed himation tied in the Isis knot (nodus Isiacus) between the breasts, Libyan corkscrew locks,
//    gilded basileion headdress (cow horns, solar disc, plumes), bronze sistrum (right) and Nile situla (left).
// 2. NW Portico Isis (attested MANN 976, CIL X 849): archaizing marble style, tight vertical pleated sheath,
//    gilded ankh key held in the left hand against an inscribed side pilaster, raised right hand (sistrum lost).
import { ball, block, limb, sculptRings, sculptTube, type StatueSink, type V3 } from "./pompeii-statue-geometry.ts";
import type { Paints } from "./pompeii-statue-figures.ts";
import type { StatueDetail } from "./pompeii-statue-jupiter.ts";

export interface IsisOptions {
  detail?: StatueDetail;
  /** "cult" for the best-guess cella image (Capitoline type); "portico" for attested archaizing MANN 976. */
  variant?: "cult" | "portico";
}

const pt = (u: number, x: number, y: number, z: number): V3 => [x * u, y * u, z * u];
const st = (u: number, x: number, y: number, z: number, rx: number, ry = rx): readonly [number, number, number, number, number] =>
  [x * u, y * u, z * u, rx * u, ry * u];

/** Classical female head with recessed orbits, carved eyelids, nose, lips, corkscrew locks, and basileion/diadem. */
function isisHead(s: StatueSink, u: number, p: Paints, close: boolean, isCult: boolean): void {
  const neckY = 1.40, headY = 1.54;
  if (!close) {
    limb(s, pt(u, 0, neckY - .02, 0), pt(u, .01, headY - .04, 0), .058 * u, .050 * u, p.flesh, 6);
    ball(s, pt(u, .02, headY + .06, 0), .098 * u, .122 * u, .086 * u, p.flesh, 8);
    ball(s, pt(u, -.01, headY + .09, 0), .112 * u, .118 * u, .112 * u, p.hair, 8);
    if (isCult) ball(s, pt(u, .02, headY + .24, 0), .036 * u, .062 * u, .052 * u, p.metal, 6);
    return;
  }

  // Slender classical neck.
  sculptTube(s, [
    st(u, -.01, neckY - .02, 0, .062, .066),
    st(u, .005, neckY + .06, 0, .050, .052),
    st(u, .015, headY - .03, 0, .048, .050),
  ], p.flesh, 12, false, false, 1.0);

  // Sculpted oval female face (soft chin, cheeks, orbital hollows, serene brow).
  const sides = 18;
  const rows: readonly (readonly [number, number, number, number, number])[] = [
    [headY - .04, .062, .054, .020, 0],
    [headY + .00, .086, .074, .022, 1],
    [headY + .045, .096, .082, .020, 2],
    [headY + .082, .094, .084, .018, 3],
    [headY + .115, .102, .086, .018, 4],
    [headY + .155, .095, .084, .006, 0],
    [headY + .185, .062, .058, -.005, 0],
  ];
  const rings: V3[][] = rows.map(([y, rx, rz, cx, feat]) =>
    Array.from({ length: sides }, (_, i): V3 => {
      const a = (i / sides) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      let r = rx;
      if (ca > .2) {
        if (feat === 3 && Math.abs(sa) > .16 && Math.abs(sa) < .56) r -= .011;
        if (feat === 4 && Math.abs(sa) < .62) r += .008;
        if (feat === 2 && Math.abs(sa) > .24 && Math.abs(sa) < .68) r += .007;
      }
      return [(cx + ca * r) * u, y * u, (-sa * rz) * u];
    }),
  );
  sculptRings(s, rings, p.flesh, true, true, 1.02);

  // Classical straight nose, eyelids, and serene lips.
  sculptTube(s, [
    st(u, .112, headY + .108, 0, .010, .011),
    st(u, .125, headY + .064, 0, .009, .011),
    st(u, .128, headY + .044, 0, .011, .013),
  ], p.flesh, 6, false, true, 1.04);
  for (const side of [-1, 1] as const) {
    ball(s, pt(u, .100, headY + .082, side * .030), .010 * u, .008 * u, .013 * u, p.flesh, 6);
  }
  sculptTube(s, [
    st(u, .104, headY + .018, -.020, .007),
    st(u, .116, headY + .016, 0, .008),
    st(u, .104, headY + .018, .020, .007),
  ], p.flesh, 6, false, false, 1.01);

  // Unified wavy cranial hair volume + tiered Libyan corkscrew locks cascading onto both shoulders.
  const hairRows: readonly (readonly [number, number, number, number])[] = [
    [headY - .14, .03, -.11, .135],
    [headY - .04, .02, -.12, .132],
    [headY + .06, .04, -.12, .126],
    [headY + .13, .10, -.11, .114],
    [headY + .18, .09, -.09, .094],
    [headY + .20, .04, -.04, .048],
  ];
  const hairRings: V3[][] = hairRows.map(([y, xf, xb, rz], rIdx) =>
    Array.from({ length: 16 }, (_, i): V3 => {
      const a = (i / 16) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const cut = rIdx < 3 && ca > .1 ? (ca - .1) * .08 : 0;
      const wave = Math.sin(a * 9 + rIdx * .6) * .009;
      const x = ca >= 0 ? (xf - cut + wave) * ca : (xb - wave * .5) * (-ca);
      return [x * u, y * u, -sa * (rz + wave * .4) * u];
    }),
  );
  sculptRings(s, hairRings, p.hair, true, true, .95);
  for (const side of [-1, 1] as const) {
    // Front corkscrew tresses falling over the collarbones (diagnostic Isiac hairstyle).
    for (const [dx, dz, len] of [[.042, .088, .26], [.005, .112, .28]] as const) {
      sculptTube(s, [
        st(u, dx, headY + .12, side * dz, .020),
        st(u, dx + .012, headY + .03, side * (dz + .015), .022),
        st(u, dx + .020, headY - len * .45, side * (dz + .025), .021),
        st(u, dx + .030, headY - len, side * (dz + .035), .016),
      ], p.hair, 6, true, true, .96);
    }
  }

  // Gilded diadem + basileion crown (lunar cow horns cradling solar disc and twin plumes) for the cult statue.
  sculptTube(s, [
    st(u, -.07, headY + .155, -.085, .010), st(u, .03, headY + .175, -.085, .011),
    st(u, .105, headY + .152, 0, .012),
    st(u, .03, headY + .175, .085, .011), st(u, -.07, headY + .155, .085, .010),
  ], p.metal, 6, false, false, 1.06);
  if (isCult) {
    // Solar disc seated on the brow diadem, flanked by curved cow horns and backed by twin plumes.
    ball(s, pt(u, .048, headY + .228, 0), .018 * u, .036 * u, .036 * u, p.metal, 10);
    for (const side of [-1, 1] as const) {
      sculptTube(s, [
        st(u, .045, headY + .185, side * .016, .010),
        st(u, .045, headY + .215, side * .058, .009),
        st(u, .042, headY + .265, side * .066, .007),
        st(u, .040, headY + .300, side * .042, .004),
      ], p.metal, 6, false, true, 1.08);
      sculptTube(s, [
        st(u, .020, headY + .200, side * .018, .010, .016),
        st(u, .016, headY + .270, side * .022, .010, .018),
        st(u, .014, headY + .315, side * .018, .007, .012),
      ], p.metal, 6, false, true, 1.04);
    }
  }
}

/** Contrapposto draped chiton skirt, clinging over the advanced right knee, plus sandalled marble feet. */
function isisLowerDrapery(s: StatueSink, u: number, p: Paints, close: boolean, isCult: boolean): void {
  const sides = close ? 24 : 10;
  const skirtPaint = isCult ? p.trim : p.cloth;
  // [y, rxFront, rxBack, rz, foldAmp, kneeAdv]
  const allLevels: readonly (readonly [number, number, number, number, number, number])[] = [
    [.05, .175, .165, .215, .018, .012],
    [.24, .162, .155, .200, .020, .024],
    [.46, .155, .148, .188, .020, .042],
    [.68, .156, .148, .192, .018, .030],
    [.88, .152, .150, .198, .015, .010],
    [1.04, .134, .130, .162, .012, .000],
  ];
  const levels = close ? allLevels : [allLevels[0]!, allLevels[2]!, allLevels[5]!];
  const rings: V3[][] = levels.map(([y, rxf, rxb, rz, amp, knee], idx) =>
    Array.from({ length: sides }, (_, i): V3 => {
      const a = (i / sides) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const rightKnee = isCult && ca > 0 ? Math.exp(-Math.pow(a + .52, 2) * 6.5) * knee : 0;
      const pleats = close ? Math.sin(a * (isCult ? 12 : 14) + (isCult ? idx * .18 : 0)) * amp * (.45 + .55 * Math.max(0, ca)) : 0;
      const x = (ca >= 0 ? rxf * ca + rightKnee : -rxb * (-ca)) + pleats * ca;
      const z = -sa * (rz + (close ? Math.cos(a * 8) * .007 : 0));
      return [x * u, y * u, z * u];
    }),
  );
  sculptRings(s, rings, skirtPaint, true, true, .98);

  // Marble plinth base and sandalled feet emerging gently beneath the hem.
  block(s, -.18 * u, 0, -.20 * u, .36 * u, .055 * u, .40 * u, p.flesh, .92);
  for (const [fx, fz] of (isCult ? [[.13, .075], [.08, -.075]] : [[.10, .065], [.10, -.065]]) as readonly (readonly [number, number])[]) {
    ball(s, pt(u, fx, .072, fz), .068 * u, .026 * u, .036 * u, p.flesh, close ? 8 : 5);
  }
}

/** Upper torso, fringed himation wrapped diagonally and tied in the Isis knot (nodus Isiacus), and cloak. */
function isisTorsoAndMantle(s: StatueSink, u: number, p: Paints, close: boolean, isCult: boolean): void {
  const sides = close ? 20 : 8;
  // [y, rxFront, rxBack, rz, bustBoost]
  const allLevels: readonly (readonly [number, number, number, number, number])[] = [
    [1.00, .132, .128, .158, .000],
    [1.12, .136, .126, .168, .016],
    [1.22, .148, .128, .188, .042],
    [1.30, .140, .124, .204, .026],
    [1.37, .112, .106, .185, .004],
    [1.42, .078, .076, .098, .000],
  ];
  const levels = close ? allLevels : [allLevels[0]!, allLevels[2]!, allLevels[5]!];
  const rings: V3[][] = levels.map(([y, rxf, rxb, rz, bust]) =>
    Array.from({ length: sides }, (_, i): V3 => {
      const a = (i / sides) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      let rx = ca >= 0 ? rxf : rxb;
      if (close && ca > 0 && bust > 0) {
        const lobe = Math.pow(Math.max(0, Math.sin(Math.abs(a) * 2.1)), 2) * ca;
        const valley = Math.exp(-a * a * 20) * bust * .45;
        rx += bust * lobe - valley;
      }
      return [(ca * rx) * u, y * u, (-sa * rz) * u];
    }),
  );
  sculptRings(s, rings, isCult ? p.trim : p.cloth, true, true, 1.0);

  if (isCult) {
    // Fringed indigo-blue himation draped diagonally from left hip across torso to right shoulder, tied in the Isis knot.
    sculptTube(s, [
      st(u, -.11, .70, -.16, .036, .064),
      st(u, .06, .88, -.15, .036, .068),
      st(u, .155, 1.06, -.05, .032, .062),
      st(u, .165, 1.21, .00, .030, .054),
      st(u, .10, 1.31, .13, .028, .052),
      st(u, -.08, 1.33, .14, .032, .054),
    ], p.cloth, close ? 10 : 6, true, true, 1.02);
    // Companion fold from left shoulder meeting at the central chest knot, plus hanging fringed cloak down left flank.
    sculptTube(s, [
      st(u, -.09, 1.33, -.14, .032, .056),
      st(u, .09, 1.31, -.13, .028, .052),
      st(u, .165, 1.21, .00, .030, .054),
      st(u, .15, 1.04, .05, .024, .048),
      st(u, .125, .78, .07, .022, .042),
    ], p.cloth, close ? 10 : 6, true, true, .96);
    // Diagnostic Isis knot (nodus Isiacus) centered between the breasts with gilded fringe accent.
    ball(s, pt(u, .195, 1.215, 0), .036 * u, .040 * u, .044 * u, p.cloth, close ? 10 : 6);
    if (close) {
      sculptTube(s, [
        st(u, .185, 1.17, -.018, .016), st(u, .180, 1.02, -.032, .018), st(u, .165, .86, -.045, .015),
      ], p.cloth, 6, false, true, .94);
      // Pleated mantle cascade behind left arm down to ankle.
      sculptTube(s, [
        st(u, -.10, 1.32, -.16, .048, .058),
        st(u, -.13, .95, -.19, .054, .064),
        st(u, -.14, .48, -.20, .056, .064),
        st(u, -.13, .14, -.19, .048, .054),
      ], p.cloth, 8, true, true, .92);
      // Gilded hem border along the diagonal himation edge.
      sculptTube(s, [
        st(u, .10, .86, -.16, .009), st(u, .20, 1.06, -.04, .009), st(u, .19, 1.20, .04, .009),
      ], p.metal, 5, false, false, 1.06);
    }
  } else if (close) {
    // Archaizing MANN 976 symmetrical gilded girdle and vertical central mantle fold.
    sculptTube(s, [
      st(u, .135, 1.06, -.15, .014), st(u, .152, 1.05, 0, .015), st(u, .135, 1.06, .15, .014),
    ], p.metal, 6, false, false, 1.05);
  }
}

/** Arms, hands, and diagnostic ritual attributes: sistrum + situla (cult) or ankh + inscribed pilaster (MANN 976). */
function isisArmsAndAttributes(s: StatueSink, u: number, p: Paints, close: boolean, isCult: boolean): void {
  const seg = close ? 10 : 6;
  // Right arm (z > 0): bent forward and raised at chest/shoulder height (holding bronze sistrum in cult statue;
  // in attested MANN 976 the sistrum is lost, so the raised hand is empty).
  const rHand = pt(u, isCult ? .24 : .22, isCult ? 1.32 : 1.18, .22);
  sculptTube(s, [
    st(u, -.01, 1.32, .14, .060, .054),
    st(u, .00, 1.30, .20, .054, .048),
    st(u, .02, 1.17, .24, .046, .042),
    st(u, .08, 1.08, .25, .042, .038),
    st(u, .16, 1.18, .23, .038, .034),
    st(u, rHand[0] / u, rHand[1] / u, rHand[2] / u, .030, .026),
  ], p.flesh, seg, false, true, 1.0);
  ball(s, rHand, .032 * u, .034 * u, .026 * u, p.flesh, close ? 8 : 5);

  if (isCult) {
    // Gilded bronze sistrum in raised right hand: handle, oval loop, and three horizontal rattle bars.
    const [sx, sy, sz] = [rHand[0] / u + .02, rHand[1] / u, rHand[2] / u];
    limb(s, pt(u, sx, sy - .05, sz), pt(u, sx, sy + .09, sz), .011 * u, .012 * u, p.metal, 6);
    for (const side of [-1, 1] as const) {
      sculptTube(s, [
        st(u, sx, sy + .09, sz, .008),
        st(u, sx, sy + .14, sz + side * .042, .008),
        st(u, sx, sy + .22, sz + side * .040, .008),
        st(u, sx, sy + .26, sz, .008),
      ], p.metal, 5, false, false, 1.08);
    }
    if (close) {
      for (const dy of [.13, .17, .21]) {
        limb(s, pt(u, sx, sy + dy, sz - .052), pt(u, sx, sy + dy, sz + .052), .005 * u, .005 * u, p.metal, 4);
      }
    }
  }

  // Left arm (z < 0): lowered gracefully along the left flank holding the bronze Nile situla (cult) or gilded ankh (MANN 976).
  const lHand = pt(u, .12, .84, -.23);
  sculptTube(s, [
    st(u, -.01, 1.32, -.14, .060, .054),
    st(u, -.01, 1.30, -.20, .054, .048),
    st(u, .00, 1.14, -.24, .046, .042),
    st(u, .04, .98, -.25, .040, .036),
    st(u, lHand[0] / u, lHand[1] / u, lHand[2] / u, .030, .026),
  ], p.flesh, seg, false, true, 1.0);
  ball(s, lHand, .030 * u, .032 * u, .026 * u, p.flesh, close ? 8 : 5);

  const [lx, ly, lz] = [lHand[0] / u, lHand[1] / u, lHand[2] / u];
  if (isCult) {
    // Bronze Nile water situla hanging from the left hand by its arched handle.
    sculptTube(s, [
      st(u, lx, ly - .01, lz, .007),
      st(u, lx, ly - .07, lz - .03, .007),
      st(u, lx, ly - .07, lz + .03, .007),
      st(u, lx, ly - .01, lz, .007),
    ], p.metal, 5, false, false, 1.04);
    sculptTube(s, [
      st(u, lx, ly - .07, lz, .034),
      st(u, lx, ly - .12, lz, .048),
      st(u, lx, ly - .19, lz, .044),
      st(u, lx, ly - .23, lz, .024),
    ], p.metal, close ? 10 : 6, true, true, 1.04);
  } else {
    // Attested MANN 976: inscribed marble pilaster beside left leg + gilded ankh key leaning against it.
    block(s, (lx - .055) * u, .055 * u, (lz - .075) * u, .11 * u, .78 * u, .11 * u, p.flesh, .90);
    limb(s, pt(u, lx + .02, ly - .02, lz), pt(u, lx + .02, ly - .24, lz), .012 * u, .012 * u, p.metal, 6);
    limb(s, pt(u, lx + .02, ly - .08, lz - .055), pt(u, lx + .02, ly - .08, lz + .055), .011 * u, .011 * u, p.metal, 6);
    ball(s, pt(u, lx + .02, ly + .035, lz), .014 * u, .042 * u, .032 * u, p.metal, 8);
  }
}

/**
 * Draw a sculpted standing Isis statue at total height H (default 1.28 m for cella cult image, 0.85 m for MANN 976).
 * Feet rest on plinth at y = 0, facing +x. Supports close/far LODs and "cult" vs "portico" variants.
 */
export function drawIsisSculpture(s: StatueSink, H: number, p: Paints, opts: IsisOptions = {}): void {
  const isCult = (opts.variant ?? "cult") === "cult";
  // Cult statue includes basileion crown (~1.85 u total); portico statue ends at head crown (~1.73 u).
  const u = H / (isCult ? 1.85 : 1.73);
  const close = (opts.detail ?? "close") === "close";
  isisLowerDrapery(s, u, p, close, isCult);
  isisTorsoAndMantle(s, u, p, close, isCult);
  isisArmsAndAttributes(s, u, p, close, isCult);
  isisHead(s, u, p, close, isCult);
}
