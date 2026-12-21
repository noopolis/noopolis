// Sculpted colossal head for the Pompeii Capitolium Jupiter (MANN 6266 / MANN 6260 acrolithic marble heads;
// Zeus of Otricoli Vatican type analogue for parted leonine anastole hair and unified flowing beard).
import { ball, limb, sculptRings, sculptTube, type StatueSink, type V3 } from "./pompeii-statue-geometry.ts";
import type { Paints } from "./pompeii-statue-figures.ts";

const pt = (u: number, x: number, y: number, z: number): V3 => [x * u, y * u, z * u];
const st = (u: number, x: number, y: number, z: number, rx: number, ry = rx): readonly [number, number, number, number, number] =>
  [x * u, y * u, z * u, rx * u, ry * u];

/** Continuous unified Otricoli-style beard mass wrapping the jaw and upper chest with carved undulating lock waves. */
function sculptedBeard(s: StatueSink, u: number, p: Paints): void {
  const sides = 14;
  // [y, xFront, xBack, rz, cx, waveAmp, centerPart]
  const rows: readonly (readonly [number, number, number, number, number, number, number])[] = [
    [2.60, .178, .01, .165, .02, .006, .000],
    [2.54, .212, .01, .178, .02, .013, .008],
    [2.47, .218, .02, .176, .02, .018, .012],
    [2.40, .206, .03, .162, .02, .020, .014],
    [2.33, .178, .05, .135, .02, .018, .012],
    [2.27, .125, .06, .092, .02, .012, .008],
  ];
  const rings: V3[][] = rows.map(([y, xf, xb, rz, cx, wave, part], rIdx) =>
    Array.from({ length: sides }, (_, i): V3 => {
      const a = (i / sides) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      // Undulating carved curl ridges across the front and sides of the beard, fading smoothly behind the jaw.
      const frontMask = Math.max(0, Math.min(1, (ca + .25) / 1.15));
      const lockWave = Math.sin(a * 7 + rIdx * .55) * wave * frontMask;
      const cleft = ca > .3 ? Math.exp(-a * a * 26) * part : 0;
      const x = ca >= 0 ? cx + (xf - cx + lockWave - cleft) * ca : cx + xb * ca;
      const z = -sa * (rz + lockWave * .45);
      return [x * u, y * u, z * u];
    }),
  );
  sculptRings(s, rings, p.hair, true, false, .96);

  // Full sweeping parted moustache blending seamlessly from below the nose into the beard mass.
  for (const side of [-1, 1] as const) {
    sculptTube(s, [
      st(u, .222, 2.612, side * .010, .024, .020),
      st(u, .220, 2.596, side * .055, .032, .026),
      st(u, .198, 2.558, side * .102, .034, .028),
      st(u, .155, 2.510, side * .142, .028, .024),
    ], p.hair, 8, true, true, .98);
  }
}

/** Continuous unified Otricoli leonine mane rising in a parted anastole crest above the brow and sweeping to the shoulders. */
function sculptedMane(s: StatueSink, u: number, p: Paints): void {
  const sides = 16;
  // [y, xFront, xBack, rz, cx, waveAmp, browArch]
  const rows: readonly (readonly [number, number, number, number, number, number, number])[] = [
    [2.30, -.04, -.21, .215, -.02, .016, 0],
    [2.44, -.02, -.23, .232, -.02, .020, 0],
    [2.60, .02, -.24, .238, -.02, .022, 0],
    [2.76, .08, -.23, .232, -.01, .022, 0],
    [2.86, .18, -.21, .218, .00, .020, 1],
    [2.94, .20, -.18, .195, -.01, .018, 1],
    [3.00, .14, -.13, .145, -.02, .012, 0],
    [3.03, .05, -.06, .068, -.02, .004, 0],
  ];
  const rings: V3[][] = rows.map(([y, xf, xb, rz, cx, wave, isCrest], rIdx) =>
    Array.from({ length: sides }, (_, i): V3 => {
      const a = (i / sides) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      // Below the brow, pull the front of the hair volume back behind the face plane so only framing waves show beside cheeks.
      const faceCut = !isCrest && ca > .15 ? (ca - .15) * .12 : 0;
      const crestLift = isCrest && ca > .2 ? Math.sin(Math.abs(a) * 2.2) * .026 * ca : 0;
      const partDip = isCrest && ca > .4 ? Math.exp(-a * a * 24) * .022 : 0;
      const lock = Math.sin(a * 8 + rIdx * .45) * wave;
      const x = ca >= 0 ? cx + (xf - faceCut + lock - partDip) * ca : cx + (xb - lock * .6) * (-ca);
      const z = -sa * (rz + lock * .45);
      return [x * u, (y + crestLift) * u, z * u];
    }),
  );
  sculptRings(s, rings, p.hair, true, true, .95);

  // Sculpted forehead anastole crest waves sweeping left and right from the central parting down to the temples.
  for (const side of [-1, 1] as const) {
    sculptTube(s, [
      st(u, .192, 2.895, side * .018, .038, .034),
      st(u, .200, 2.930, side * .068, .048, .042),
      st(u, .178, 2.900, side * .132, .052, .046),
      st(u, .132, 2.800, side * .178, .054, .048),
      st(u, .090, 2.660, side * .198, .050, .044),
      st(u, .058, 2.500, side * .194, .042, .038),
    ], p.hair, 8, true, true, .99);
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
  const sides = 16;
  const faceRows: readonly (readonly [number, number, number, number, number])[] = [
    [2.50, .125, .115, .02, 0],
    [2.58, .168, .146, .03, 1],
    [2.66, .186, .160, .03, 2],
    [2.72, .182, .162, .028, 3],
    [2.77, .178, .162, .025, 4],
    [2.82, .198, .168, .032, 5],
    [2.89, .186, .164, .012, 0],
    [2.96, .125, .118, -.01, 0],
  ];
  const headRings: V3[][] = faceRows.map(([y, rx, rz, cx, feat]) =>
    Array.from({ length: sides }, (_, i): V3 => {
      const a = (i / sides) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      let r = rx;
      if (ca > .18) {
        if ((feat === 3 || feat === 4) && Math.abs(sa) > .14 && Math.abs(sa) < .58) r -= feat === 4 ? .025 : .018;
        if (feat === 5 && Math.abs(sa) < .68) r += .024 * Math.cos(a * 1.4);
        if (feat === 2 && Math.abs(sa) > .24 && Math.abs(sa) < .72) r += .015;
      }
      return [(cx + ca * r) * u, y * u, (-sa * rz) * u];
    }),
  );
  sculptRings(s, headRings, p.flesh, true, true, 1.02);

  // Classical straight nose bridge, tip, and sculpted nostril wings (alae).
  sculptTube(s, [
    st(u, .206, 2.805, 0, .020, .022),
    st(u, .232, 2.715, 0, .018, .020),
    st(u, .242, 2.662, 0, .022, .025),
  ], p.flesh, 8, false, true, 1.04);
  for (const side of [-1, 1] as const) {
    ball(s, pt(u, .224, 2.658, side * .022), .014 * u, .012 * u, .014 * u, p.flesh, 6);
    // Deep-set carved eyes with upper eyelid ridge inside the orbital hollows.
    ball(s, pt(u, .182, 2.748, side * .058), .018 * u, .014 * u, .024 * u, p.flesh, 8);
    sculptTube(s, [
      st(u, .196, 2.762, side * .034, .009),
      st(u, .204, 2.768, side * .058, .010),
      st(u, .192, 2.756, side * .084, .009),
    ], p.flesh, 6, false, false, 1.03);
  }
  // Subtle lower lip emerging beneath the parted moustache.
  sculptTube(s, [
    st(u, .202, 2.578, -.036, .012),
    st(u, .216, 2.575, 0, .014),
    st(u, .202, 2.578, .036, .012),
  ], p.flesh, 6, false, false, 1.0);

  sculptedBeard(s, u, p);
  sculptedMane(s, u, p);
}
