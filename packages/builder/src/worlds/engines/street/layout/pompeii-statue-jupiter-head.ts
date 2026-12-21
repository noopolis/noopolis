// Sculpted colossal head for the Pompeii Capitolium Jupiter (MANN 6266 / MANN 6260 acrolithic marble heads;
// Zeus of Otricoli Vatican type analogue for parted leonine anastole hair and unified flowing beard).
import { ball, limb, sculptRings, sculptTube, type StatueSink, type V3 } from "./pompeii-statue-geometry.ts";
import type { Paints } from "./pompeii-statue-figures.ts";

const pt = (u: number, x: number, y: number, z: number): V3 => [x * u, y * u, z * u];
const st = (u: number, x: number, y: number, z: number, rx: number, ry = rx): readonly [number, number, number, number, number] =>
  [x * u, y * u, z * u, rx * u, ry * u];

/** Continuous unified Otricoli-style beard mass wrapping the jaw and upper chest with carved undulating lock waves. */
function sculptedBeard(s: StatueSink, u: number, p: Paints): void {
  const sides = 16;
  // [y, xFront, xBack, rz, cx, waveAmp, centerPart]
  const rows: readonly (readonly [number, number, number, number, number, number, number])[] = [
    [2.60, .178, .01, .165, .02, .008, .000],
    [2.54, .210, .01, .178, .02, .016, .010],
    [2.47, .216, .02, .176, .02, .022, .014],
    [2.40, .204, .03, .162, .02, .024, .016],
    [2.33, .176, .05, .135, .02, .020, .014],
    [2.26, .122, .06, .090, .02, .012, .008],
  ];
  const rings: V3[][] = [];
  const ao: number[][] = [];
  for (let rIdx = 0; rIdx < rows.length; rIdx++) {
    const [y, xf, xb, rz, cx, wave, part] = rows[rIdx]!;
    const r: V3[] = [];
    const aRow: number[] = [];
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const frontMask = Math.max(0, Math.min(1, (ca + .25) / 1.15));
      const waveVal = Math.sin(a * 8 + rIdx * .65);
      const lockWave = waveVal * wave * frontMask;
      const cleft = ca > .3 ? Math.exp(-a * a * 26) * part : 0;
      const x = ca >= 0 ? cx + (xf - cx + lockWave - cleft) * ca : cx + xb * ca;
      const z = -sa * (rz + lockWave * .45);
      r.push([x * u, y * u, z * u]);
      const grooveAo = 1 + waveVal * .16 * frontMask - (cleft > .004 ? .16 : 0) - (rIdx === rows.length - 1 ? .10 : 0);
      aRow.push(Math.max(.68, Math.min(1.08, grooveAo)));
    }
    rings.push(r);
    ao.push(aRow);
  }
  sculptRings(s, rings, p.hair, true, false, .96, ao);

  // Full sweeping parted moustache hugging the upper lip and blending smoothly into the cheek beard.
  for (const side of [-1, 1] as const) {
    sculptTube(s, [
      st(u, .212, 2.622, side * .008, .020, .016),
      st(u, .212, 2.608, side * .048, .026, .022),
      st(u, .192, 2.572, side * .096, .028, .024),
      st(u, .156, 2.524, side * .136, .024, .022),
    ], p.hair, 8, true, true, .96);
  }
}

/** Continuous unified Otricoli leonine mane rising in a parted anastole crest above the brow and sweeping to the shoulders. */
function sculptedMane(s: StatueSink, u: number, p: Paints): void {
  const sides = 18;
  // [y, xFront, xBack, rz, cx, waveAmp, browArch]
  const rows: readonly (readonly [number, number, number, number, number, number, number])[] = [
    [2.30, -.04, -.21, .215, -.02, .018, 0],
    [2.44, -.02, -.23, .232, -.02, .022, 0],
    [2.60, .02, -.24, .238, -.02, .024, 0],
    [2.76, .08, -.23, .232, -.01, .024, 0],
    [2.86, .18, -.21, .218, .00, .022, 1],
    [2.94, .20, -.18, .195, -.01, .020, 1],
    [3.00, .14, -.13, .145, -.02, .012, 0],
    [3.03, .05, -.06, .068, -.02, .004, 0],
  ];
  const rings: V3[][] = [];
  const ao: number[][] = [];
  for (let rIdx = 0; rIdx < rows.length; rIdx++) {
    const [y, xf, xb, rz, cx, wave, isCrest] = rows[rIdx]!;
    const r: V3[] = [];
    const aRow: number[] = [];
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const faceCut = !isCrest && ca > .15 ? (ca - .15) * .12 : 0;
      const crestLift = isCrest && ca > .2 ? Math.sin(Math.abs(a) * 2.2) * .028 * ca : 0;
      const partDip = isCrest && ca > .4 ? Math.exp(-a * a * 24) * .024 : 0;
      const waveVal = Math.sin(a * 9 + rIdx * .5);
      const lock = waveVal * wave;
      const x = ca >= 0 ? cx + (xf - faceCut + lock - partDip) * ca : cx + (xb - lock * .6) * (-ca);
      const z = -sa * (rz + lock * .45);
      r.push([x * u, (y + crestLift) * u, z * u]);
      aRow.push(Math.max(.70, Math.min(1.08, 1 + waveVal * .15 - (partDip > .008 ? .16 : 0))));
    }
    rings.push(r);
    ao.push(aRow);
  }
  sculptRings(s, rings, p.hair, true, true, .95, ao);

  // Sculpted forehead anastole crest waves sweeping left and right from the central parting down to the temples.
  for (const side of [-1, 1] as const) {
    sculptTube(s, [
      st(u, .192, 2.895, side * .018, .038, .034),
      st(u, .200, 2.932, side * .066, .048, .042),
      st(u, .178, 2.898, side * .126, .052, .046),
      st(u, .134, 2.798, side * .164, .054, .048),
      st(u, .094, 2.660, side * .182, .050, .044),
      st(u, .062, 2.500, side * .180, .042, .038),
    ], p.hair, 8, true, true, .98);
  }

  // Subtle gilded royal diadem / fillet band nested inside the hair crown.
  sculptTube(s, [
    st(u, -.15, 2.93, -.16, .014), st(u, .04, 2.96, -.16, .015),
    st(u, .185, 2.935, 0, .016),
    st(u, .04, 2.96, .16, .015), st(u, -.15, 2.93, .16, .014),
  ], p.metal, 6, false, false, 1.04);
}

/** Sculpted colossal head after MANN 6266 / Otricoli Zeus: brow, orbits, eyelids, nose, lips, unified beard and mane. */
export function drawJupiterHead(s: StatueSink, u: number, p: Paints, close: boolean): void {
  if (!close) {
    limb(s, pt(u, -.04, 2.24, 0), pt(u, 0, 2.52, 0), .135 * u, .118 * u, p.flesh, 6);
    ball(s, pt(u, .02, 2.72, 0), .185 * u, .23 * u, .16 * u, p.flesh, 8);
    ball(s, pt(u, -.02, 2.82, 0), .225 * u, .21 * u, .225 * u, p.hair, 8);
    limb(s, pt(u, .15, 2.56, 0), pt(u, .12, 2.30, 0), .135 * u, .085 * u, p.hair, 7);
    return;
  }

  // Muscular classical neck with sternocleidomastoid taper into the clavicular hollow.
  sculptTube(s, [
    st(u, -.05, 2.24, 0, .142, .152),
    st(u, -.025, 2.38, 0, .124, .132),
    st(u, .00, 2.51, 0, .118, .124),
  ], p.flesh, 14, false, false, .99);

  // Sculpted cranium and facial planes (jaw, cheeks, malar bones, deep orbits, bold Otricoli brow ridge, forehead).
  const sides = 20;
  const faceRows: readonly (readonly [number, number, number, number, number])[] = [
    [2.50, .125, .115, .020, 0],
    [2.58, .168, .146, .030, 1],
    [2.65, .186, .160, .030, 2],
    [2.70, .184, .162, .029, 6],
    [2.74, .180, .162, .026, 3],
    [2.78, .178, .162, .025, 4],
    [2.825, .202, .168, .034, 5],
    [2.89, .188, .164, .012, 0],
    [2.96, .125, .118, -.010, 0],
  ];
  const headRings: V3[][] = [];
  const headAo: number[][] = [];
  for (const [y, rx, rz, cx, feat] of faceRows) {
    const r: V3[] = [];
    const aRow: number[] = [];
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      let rad = rx;
      let vAo = 1.0;
      if (ca > .18) {
        // Deep-set orbital hollows with dark under-brow sculptural shadow.
        if ((feat === 3 || feat === 4) && Math.abs(sa) > .14 && Math.abs(sa) < .58) {
          const eyeMask = Math.sin(((Math.abs(sa) - .14) / .44) * Math.PI);
          rad -= (feat === 4 ? .032 : .022) * eyeMask;
          vAo -= (feat === 4 ? .30 : .22) * eyeMask;
        }
        // Prominent Otricoli supraorbital brow ridge with central glabella furrow.
        if (feat === 5 && Math.abs(sa) < .68) {
          const browArch = Math.cos(a * 1.4);
          const glabella = Math.exp(-a * a * 45) * .014;
          rad += .028 * browArch - glabella;
          vAo += .06 * browArch - (glabella > .006 ? .16 : 0);
        }
        // Sculpted cheekbones (malar prominences) and subtle under-cheek hollow.
        if ((feat === 2 || feat === 6) && Math.abs(sa) > .24 && Math.abs(sa) < .72) {
          rad += feat === 6 ? .018 : .014;
          vAo += feat === 6 ? .05 : -.06;
        }
      }
      r.push([(cx + ca * rad) * u, y * u, (-sa * rz) * u]);
      aRow.push(Math.max(.64, Math.min(1.08, vAo)));
    }
    headRings.push(r);
    headAo.push(aRow);
  }
  sculptRings(s, headRings, p.flesh, true, true, 1.02, headAo);

  // Classical straight nose bridge, tip, and sculpted nostril wings (alae).
  sculptTube(s, [
    st(u, .206, 2.812, 0, .020, .022),
    st(u, .232, 2.725, 0, .018, .020),
    st(u, .244, 2.668, 0, .022, .025),
  ], p.flesh, 8, false, true, 1.05);
  for (const side of [-1, 1] as const) {
    ball(s, pt(u, .224, 2.662, side * .022), .015 * u, .012 * u, .015 * u, p.flesh, 6);
    // Deep-set carved eyes: eyeball, subtle recessed iris shadow, upper and lower sculpted eyelid rims.
    ball(s, pt(u, .180, 2.752, side * .058), .018 * u, .015 * u, .024 * u, p.flesh, 8);
    ball(s, pt(u, .195, 2.752, side * .058), .007 * u, .010 * u, .011 * u, p.hair, 6);
    sculptTube(s, [
      st(u, .196, 2.766, side * .032, .009),
      st(u, .206, 2.772, side * .058, .010),
      st(u, .192, 2.758, side * .086, .009),
    ], p.flesh, 6, false, false, 1.04);
    sculptTube(s, [
      st(u, .194, 2.739, side * .036, .007),
      st(u, .200, 2.736, side * .058, .007),
      st(u, .190, 2.742, side * .082, .006),
    ], p.flesh, 6, false, false, .94);
  }
  // Sculpted lower lip emerging beneath the parted moustache with under-lip shadow.
  sculptTube(s, [
    st(u, .198, 2.582, -.036, .012),
    st(u, .214, 2.578, 0, .015),
    st(u, .198, 2.582, .036, .012),
  ], p.flesh, 6, false, false, 1.0);

  sculptedBeard(s, u, p);
  sculptedMane(s, u, p);
}
