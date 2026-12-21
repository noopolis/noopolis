// Sculpted colossal head for the Pompeii Capitolium Jupiter (MANN 6266 / MANN 6260 acrolithic marble heads;
// Zeus of Otricoli Vatican type analogue for parted leonine anastole hair and layered flowing beard).
import { ball, limb, sculptRings, sculptTube, type StatueSink, type V3 } from "./pompeii-statue-geometry.ts";
import type { Paints } from "./pompeii-statue-figures.ts";

const pt = (u: number, x: number, y: number, z: number): V3 => [x * u, y * u, z * u];
const st = (u: number, x: number, y: number, z: number, rx: number, ry = rx): readonly [number, number, number, number, number] =>
  [x * u, y * u, z * u, rx * u, ry * u];

/** Sculpted colossal head after MANN 6266 / Otricoli Zeus: brow, orbital recesses, nose, cheeks, beard and leonine mane. */
export function drawJupiterHead(s: StatueSink, u: number, p: Paints, close: boolean): void {
  if (!close) {
    limb(s, pt(u, -.05, 2.24, 0), pt(u, 0, 2.52, 0), .14 * u, .12 * u, p.flesh, 6);
    ball(s, pt(u, .02, 2.72, 0), .185 * u, .23 * u, .16 * u, p.flesh, 7);
    ball(s, pt(u, -.02, 2.82, 0), .22 * u, .20 * u, .22 * u, p.hair, 7);
    for (const side of [-1, 1] as const) limb(s, pt(u, .04, 2.82, side * .17), pt(u, .02, 2.34, side * .19), .06 * u, .04 * u, p.hair, 5);
    limb(s, pt(u, .17, 2.58, 0), pt(u, .14, 2.34, 0), .11 * u, .06 * u, p.hair, 6);
    return;
  }

  // Strong classical neck with sternocleidomastoid taper.
  sculptTube(s, [
    st(u, -.06, 2.24, 0, .145, .155),
    st(u, -.03, 2.38, 0, .128, .135),
    st(u, .00, 2.50, 0, .122, .128),
  ], p.flesh, 12, false, false, .98);

  // Sculpted cranium and facial planes (brow ridge, orbital sockets, cheekbones, jaw).
  const sides = 16;
  const faceRows: readonly (readonly [number, number, number, number, number])[] = [
    [2.48, .12, .11, .02, 0],
    [2.56, .165, .145, .03, 1],
    [2.66, .185, .160, .03, 2],
    [2.74, .180, .162, .025, 3],
    [2.81, .195, .168, .03, 4],
    [2.89, .182, .164, .01, 0],
    [2.96, .125, .118, -.01, 0],
  ];
  const headRings: V3[][] = faceRows.map(([y, rx, rz, cx, feat]) =>
    Array.from({ length: sides }, (_, i): V3 => {
      const a = (i / sides) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      let r = rx;
      if (ca > .2) {
        if (feat === 3 && Math.abs(sa) > .16 && Math.abs(sa) < .58) r -= .022;
        if (feat === 4 && Math.abs(sa) < .65) r += .022;
        if (feat === 2 && Math.abs(sa) > .25 && Math.abs(sa) < .72) r += .012;
      }
      return [(cx + ca * r) * u, y * u, (-sa * rz) * u];
    }),
  );
  sculptRings(s, headRings, p.flesh, true, true, 1.02);

  // Classical straight nose bridge and tip.
  sculptTube(s, [
    st(u, .205, 2.79, 0, .022, .024),
    st(u, .232, 2.70, 0, .020, .022),
    st(u, .240, 2.65, 0, .024, .028),
  ], p.flesh, 6, false, true, 1.04);
  // Deep-set carved eyelids / eyeballs inside the recessed orbits (MANN 6266 / Otricoli gaze).
  for (const side of [-1, 1] as const) {
    ball(s, pt(u, .178, 2.742, side * .060), .018 * u, .014 * u, .024 * u, p.flesh, 6);
  }
  // Parted flowing moustache sweeping over the upper lip into the beard.
  for (const side of [-1, 1] as const) {
    sculptTube(s, [
      st(u, .225, 2.605, side * .015, .024),
      st(u, .212, 2.580, side * .068, .028),
      st(u, .178, 2.525, side * .112, .026),
    ], p.hair, 6, true, true, .96);
  }

  // Full layered Otricoli-style beard framing the jaw and descending onto the upper chest.
  const beardLocks = [
    [0, .205, 2.55, .175, 2.34, .052],
    [-1, .19, 2.56, .155, 2.37, .048], [1, .19, 2.56, .155, 2.37, .048],
    [-2, .15, 2.60, .125, 2.42, .044], [2, .15, 2.60, .125, 2.42, .044],
  ] as const;
  for (const [k, x0, y0, x1, y1, r] of beardLocks) {
    const z0 = k * .048, z1 = k * .054;
    sculptTube(s, [
      st(u, x0, y0, z0, r * .95),
      st(u, (x0 + x1) * .52 + .02, (y0 + y1) * .5, (z0 + z1) * .5, r),
      st(u, x1, y1, z1, r * .55),
    ], p.hair, 7, true, true, .94);
  }

  // Leonine parted hair (anastole) rising smoothly above the brow and cascading in thick waves to the shoulders.
  ball(s, pt(u, -.03, 2.83, 0), .205 * u, .185 * u, .195 * u, p.hair, 12);
  for (const side of [-1, 1] as const) {
    sculptTube(s, [
      st(u, .178, 2.885, side * .022, .044),
      st(u, .186, 2.915, side * .072, .052),
      st(u, .168, 2.885, side * .135, .056),
      st(u, .130, 2.785, side * .182, .058),
      st(u, .095, 2.630, side * .204, .055),
      st(u, .065, 2.450, side * .200, .046),
      st(u, .045, 2.280, side * .185, .032),
    ], p.hair, 7, true, true, .98);
    sculptTube(s, [
      st(u, .05, 2.92, side * .11, .056),
      st(u, .02, 2.76, side * .20, .060),
      st(u, -.01, 2.54, side * .215, .054),
      st(u, -.02, 2.32, side * .205, .038),
    ], p.hair, 7, true, true, .93);
    sculptTube(s, [
      st(u, -.12, 2.88, side * .12, .058),
      st(u, -.16, 2.66, side * .185, .060),
      st(u, -.16, 2.42, side * .185, .048),
    ], p.hair, 6, true, true, .88);
  }
  // Subtle royal diadem / fillet band across the hair crown (reconstructed cult-image detail).
  sculptTube(s, [
    st(u, -.14, 2.92, -.16, .016), st(u, .04, 2.95, -.16, .016),
    st(u, .18, 2.92, 0, .018),
    st(u, .04, 2.95, .16, .016), st(u, -.14, 2.92, .16, .016),
  ], p.metal, 6, false, false, 1.06);
}
