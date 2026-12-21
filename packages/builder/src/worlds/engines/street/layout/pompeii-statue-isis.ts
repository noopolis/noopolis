// Sculpted standing Isis statues for the Pompeii Temple of Isis (VIII.7.28):
// 1. Cella cult image (best-guess reconstruction authorized by user, distinct from portico findspot MANN 976):
//    Hellenistic-Roman Isis after Capitoline Museums MC 744 and Campanian Iseum comparanda: contrapposto draped
//    chiton, fringed himation tied in the Isis knot (nodus Isiacus) between the breasts, Libyan corkscrew locks,
//    gilded basileion headdress (cow horns, solar disc, plumes), bronze sistrum (right) and Nile situla (left).
// 2. NW Portico Isis (attested MANN 976, CIL X 849): archaizing marble style, tight vertical pleated sheath,
//    gilded ankh key held in the left hand against an inscribed side pilaster, raised right hand (sistrum lost).
import { ball, block, limb, sculptRings, sculptTube, type StatueSink, type V3 } from "./pompeii-statue-geometry.ts";
import type { Paints } from "./pompeii-statue-figures.ts";
import { drawIsisHead } from "./pompeii-statue-isis-head.ts";
import type { StatueDetail } from "./pompeii-statue-jupiter.ts";

export interface IsisOptions {
  detail?: StatueDetail;
  /** "cult" for the best-guess cella image (Capitoline type); "portico" for attested archaizing MANN 976. */
  variant?: "cult" | "portico";
}

const pt = (u: number, x: number, y: number, z: number): V3 => [x * u, y * u, z * u];
const st = (u: number, x: number, y: number, z: number, rx: number, ry = rx): readonly [number, number, number, number, number] =>
  [x * u, y * u, z * u, rx * u, ry * u];

/** Contrapposto draped chiton skirt with flared organic hem, advanced right knee, deep inter-leg flutes and feet. */
function isisLowerDrapery(s: StatueSink, u: number, p: Paints, close: boolean, isCult: boolean): void {
  const sides = close ? 24 : 10;
  const skirtPaint = isCult ? p.trim : p.cloth;
  // [y, rxFront, rxBack, rz, czShift, foldAmp, kneeAdv, legValley]
  const allLevels: readonly (readonly [number, number, number, number, number, number, number, number])[] = [
    [.05, .198, .178, .252, .000, .034, .016, .042],
    [.22, .172, .160, .218, -.004, .032, .038, .048],
    [.44, .160, .152, .196, -.008, .030, .068, .050],
    [.66, .162, .154, .206, -.016, .026, .046, .036],
    [.86, .158, .156, .212, -.020, .020, .014, .016],
    [1.03, .122, .120, .146, -.010, .014, .000, .004],
  ];
  const levels = close ? allLevels : [allLevels[0]!, allLevels[2]!, allLevels[5]!];
  const rings: V3[][] = [];
  const ao: number[][] = [];
  for (let idx = 0; idx < levels.length; idx++) {
    const [y, rxf, rxb, rz, cz, amp, knee, valley] = levels[idx]!;
    const r: V3[] = [];
    const aRow: number[] = [];
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      // Advanced right knee (sa < 0 -> +z) with clinging fabric; recessed inter-leg valley; columnar left-leg flutes.
      const rightKnee = isCult && ca > 0 ? Math.exp(-Math.pow(a + .52, 2) * 5.8) * knee : 0;
      const midValley = ca > 0 ? Math.exp(-Math.pow(a - .05, 2) * 14) * valley * (isCult ? 1 : .65) : 0;
      const phase = isCult ? idx * .32 * (sa < 0 ? 1 : -.5) : 0;
      const foldWave = Math.sin(a * (isCult ? 12 : 14) + phase) * .72 + Math.sin(a * 6 - phase) * .28;
      // Reduce pleat ripple directly over the taut right knee so the knee reads cleanly against deep folds beside it.
      const taut = 1 - Math.min(.75, rightKnee * 10);
      const pleats = close ? foldWave * amp * (.40 + .60 * Math.max(0, ca)) * taut : 0;
      const x = (ca >= 0 ? rxf * ca + rightKnee - midValley : -rxb * (-ca)) + pleats * ca;
      const z = (isCult ? cz : 0) - sa * (rz + (close ? Math.cos(a * 8 + phase) * .012 : 0));
      const hemWave = close && idx === 0 ? Math.sin(a * 10) * .012 * Math.max(0, ca) : 0;
      r.push([x * u, (y + hemWave) * u, z * u]);
      const vAo = close
        ? 1 + foldWave * .22 * Math.max(0, ca) * taut - midValley * 5.5 + rightKnee * 1.4 - (idx === 0 ? .10 : 0)
        : 1;
      aRow.push(Math.max(.58, Math.min(1.10, vAo)));
    }
    rings.push(r);
    ao.push(aRow);
  }
  sculptRings(s, rings, skirtPaint, true, true, .99, close ? ao : undefined);

  // Carved diagonal catenary pull-folds radiating from the advanced right knee across to the left shin.
  if (close && isCult) {
    for (const [y0, y1, rad] of [[.50, .34, .016], [.36, .18, .015]] as const) {
      sculptTube(s, [
        st(u, .195, y0, .095, rad * .85),
        st(u, .165, (y0 + y1) * .5, .005, rad),
        st(u, .155, y1, -.115, rad * .95),
      ], skirtPaint, 5, false, false, 1.04);
    }
  } else if (close && !isCult) {
    // Archaizing MANN 976 central vertical swallowtail pleat cascade (paryphe).
    sculptTube(s, [
      st(u, .155, 1.02, 0, .022, .034),
      st(u, .168, .58, 0, .026, .042),
      st(u, .195, .08, 0, .030, .052),
    ], skirtPaint, 6, true, true, 1.04);
  }

  // Marble plinth base and sandalled feet emerging gently beneath the hem.
  block(s, -.20 * u, 0, -.23 * u, .40 * u, .055 * u, .46 * u, p.flesh, .92);
  for (const [fx, fz] of (isCult ? [[.16, .085], [.09, -.080]] : [[.12, .070], [.12, -.070]]) as readonly (readonly [number, number])[]) {
    ball(s, pt(u, fx, .072, fz), .072 * u, .026 * u, .036 * u, p.flesh, close ? 8 : 5);
  }
}

/** Upper torso, wrapped fringed himation tied in the Isis knot (nodus Isiacus), and cascading cloak. */
function isisTorsoAndMantle(s: StatueSink, u: number, p: Paints, close: boolean, isCult: boolean): void {
  const sides = close ? 20 : 8;
  // [y, rxFront, rxBack, rz, bustBoost]
  const allLevels: readonly (readonly [number, number, number, number, number])[] = [
    [1.00, .122, .120, .148, .000],
    [1.12, .134, .124, .166, .020],
    [1.22, .148, .126, .188, .048],
    [1.30, .140, .124, .204, .028],
    [1.37, .112, .106, .185, .004],
    [1.42, .076, .074, .096, .000],
  ];
  const levels = close ? allLevels : [allLevels[0]!, allLevels[2]!, allLevels[5]!];
  const rings: V3[][] = [];
  const ao: number[][] = [];
  for (let idx = 0; idx < levels.length; idx++) {
    const [y, rxf, rxb, rz, bust] = levels[idx]!;
    const r: V3[] = [];
    const aRow: number[] = [];
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      let rx = ca >= 0 ? rxf : rxb;
      let vAo = 1.0;
      if (close && ca > 0 && bust > 0) {
        const lobe = Math.pow(Math.max(0, Math.sin(Math.abs(a) * 2.1)), 1.9) * ca;
        const valley = Math.exp(-a * a * 20) * bust * .48;
        rx += bust * lobe - valley;
        vAo = 1 + (idx === 2 ? .06 * lobe : 0) - (idx === 1 ? .14 * lobe : 0) - (valley > .01 ? .14 : 0);
      }
      r.push([(ca * rx) * u, y * u, (-sa * rz) * u]);
      aRow.push(Math.max(.74, Math.min(1.08, vAo)));
    }
    rings.push(r);
    ao.push(aRow);
  }
  sculptRings(s, rings, isCult ? p.trim : p.cloth, true, true, 1.0, close ? ao : undefined);

  if (isCult) {
    // Continuous wrapped indigo-blue himation draped diagonally across the hips and lower waist (no floating stripes).
    const wrapSides = close ? 22 : 8;
    const wrapRows: readonly (readonly [number, number, number, number, number])[] = [
      [.60, .170, .160, .212, -.010],
      [.72, .172, .162, .216, -.014],
      [.85, .170, .162, .218, -.016],
      [.98, .150, .142, .182, -.010],
    ];
    const wRings: V3[][] = [];
    const wAo: number[][] = [];
    for (let idx = 0; idx < wrapRows.length; idx++) {
      const [yBase, rxf, rxb, rz, cz] = wrapRows[idx]!;
      const r: V3[] = [];
      const aRow: number[] = [];
      for (let i = 0; i < wrapSides; i++) {
        const a = (i / wrapSides) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        // Diagonal hem rising from left hip (sa > 0 -> -z) toward right waist (sa < 0 -> +z).
        const diagY = yBase - sa * .11;
        const fold = close ? Math.sin(a * 10 + idx * .85) * .014 * (.4 + .6 * Math.max(0, ca)) : 0;
        const x = (ca >= 0 ? rxf * ca : -rxb * (-ca)) + fold * ca;
        const z = cz - sa * (rz + (close ? Math.cos(a * 7 + idx * .5) * .008 : 0));
        r.push([x * u, diagY * u, z * u]);
        aRow.push(Math.max(.66, Math.min(1.10, 1 + (close ? Math.sin(a * 10 + idx * .85) * .18 * Math.max(0, ca) : 0))));
      }
      wRings.push(r);
      wAo.push(aRow);
    }
    sculptRings(s, wRings, p.cloth, true, true, .98, close ? wAo : undefined);
    // Upper shoulder-to-knot diagonal folds gathering into the central nodus Isiacus between the breasts.
    sculptTube(s, [
      st(u, -.08, 1.33, .14, .028, .048),
      st(u, .10, 1.31, .13, .026, .048),
      st(u, .172, 1.215, .00, .028, .050),
      st(u, .158, 1.04, -.07, .028, .054),
      st(u, .08, .88, -.16, .030, .056),
    ], p.cloth, close ? 8 : 6, true, true, 1.02);
    sculptTube(s, [
      st(u, -.09, 1.33, -.14, .028, .050),
      st(u, .09, 1.31, -.13, .026, .048),
      st(u, .172, 1.215, .00, .028, .050),
      st(u, .158, 1.05, .06, .024, .046),
    ], p.cloth, close ? 8 : 6, true, true, .95);
    // Diagnostic Isis knot (nodus Isiacus) + twin cascading fringed tails + pleated left-flank cloak.
    ball(s, pt(u, .196, 1.215, 0), .036 * u, .038 * u, .044 * u, p.cloth, close ? 8 : 6);
    if (close) {
      for (const [dz, len, sh] of [[-.020, .38, .96], [.024, .32, 1.02]] as const) {
        sculptTube(s, [
          st(u, .185, 1.17, dz, .016), st(u, .182, 1.17 - len * .5, dz * 1.6, .018), st(u, .172, 1.17 - len, dz * 2.1, .014),
        ], p.cloth, 5, false, true, sh);
      }
      sculptTube(s, [
        st(u, -.10, 1.32, -.16, .046, .056),
        st(u, -.13, .95, -.20, .052, .062),
        st(u, -.14, .48, -.22, .054, .062),
        st(u, -.13, .14, -.21, .046, .054),
      ], p.cloth, 8, true, true, .92);
      sculptTube(s, [
        st(u, .08, .72, -.19, .009), st(u, .18, .85, -.02, .009), st(u, .16, .96, .14, .009),
      ], p.metal, 5, false, false, 1.06);
    }
  } else if (close) {
    // Archaizing MANN 976 sculpted waist overfold (kolpos) and gilded girdle.
    sculptTube(s, [
      st(u, -.12, 1.04, -.16, .024, .032),
      st(u, .135, 1.02, -.14, .026, .034),
      st(u, .152, 1.00, .00, .028, .036),
      st(u, .135, 1.02, .14, .026, .034),
      st(u, -.12, 1.04, .16, .024, .032),
    ], p.cloth, 6, true, true, .98);
    sculptTube(s, [
      st(u, .138, 1.06, -.15, .014), st(u, .156, 1.05, 0, .015), st(u, .138, 1.06, .15, .014),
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
    st(u, -.01, 1.30, .11, .056, .052),
    st(u, .00, 1.29, .19, .054, .048),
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
    st(u, -.01, 1.30, -.11, .056, .052),
    st(u, -.01, 1.29, -.19, .054, .048),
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
  drawIsisHead(s, u, p, close, isCult);
}
