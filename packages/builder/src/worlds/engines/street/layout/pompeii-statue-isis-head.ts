// Sculpted classical female head for the Pompeii Temple of Isis (VIII.7.28) statues:
// recessed orbital hollows, arched brows, carved eyelids, pigmented irises (attested on Pompeian painted marble Isis),
// nose bridge and alae, parted lips, tiered Libyan corkscrew locks, gilded diadem and cult basileion headdress.
import { ball, limb, sculptRings, sculptTube, type StatueSink, type V3 } from "./pompeii-statue-geometry.ts";
import type { Paints } from "./pompeii-statue-figures.ts";

const pt = (u: number, x: number, y: number, z: number): V3 => [x * u, y * u, z * u];
const st = (u: number, x: number, y: number, z: number, rx: number, ry = rx): readonly [number, number, number, number, number] =>
  [x * u, y * u, z * u, rx * u, ry * u];

/** Classical female head with recessed orbits, carved eyelids, nose, lips, corkscrew locks, and basileion/diadem. */
export function drawIsisHead(s: StatueSink, u: number, p: Paints, close: boolean, isCult: boolean): void {
  const neckY = 1.40, headY = 1.54;
  if (!close) {
    limb(s, pt(u, 0, neckY - .02, 0), pt(u, .01, headY - .04, 0), .058 * u, .050 * u, p.flesh, 6);
    ball(s, pt(u, .02, headY + .06, 0), .098 * u, .122 * u, .086 * u, p.flesh, 8);
    ball(s, pt(u, -.01, headY + .09, 0), .112 * u, .118 * u, .112 * u, p.hair, 8);
    if (isCult) ball(s, pt(u, .02, headY + .24, 0), .036 * u, .062 * u, .052 * u, p.metal, 6);
    return;
  }

  // Slender classical neck with gentle throat taper.
  sculptTube(s, [
    st(u, -.01, neckY - .02, 0, .060, .064),
    st(u, .005, neckY + .06, 0, .048, .050),
    st(u, .016, headY - .03, 0, .046, .048),
  ], p.flesh, 12, false, false, .99);

  // Sculpted oval female face: tapered chin, cheekbones, recessed orbital hollows, arched brows, serene forehead.
  const sides = 20;
  const rows: readonly (readonly [number, number, number, number, number])[] = [
    [headY - .042, .056, .046, .022, 0],
    [headY - .005, .084, .070, .024, 1],
    [headY + .032, .096, .080, .022, 2],
    [headY + .062, .096, .082, .020, 5],
    [headY + .084, .093, .084, .018, 3],
    [headY + .104, .094, .085, .018, 6],
    [headY + .122, .103, .086, .020, 4],
    [headY + .158, .095, .084, .006, 0],
    [headY + .186, .060, .056, -.005, 0],
  ];
  const rings: V3[][] = [];
  const faceAo: number[][] = [];
  for (const [y, rx, rz, cx, feat] of rows) {
    const r: V3[] = [];
    const aRow: number[] = [];
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      let rad = rx;
      let vAo = 1.0;
      if (ca > .18) {
        if ((feat === 3 || feat === 6) && Math.abs(sa) > .15 && Math.abs(sa) < .58) {
          const m = Math.sin(((Math.abs(sa) - .15) / .43) * Math.PI);
          rad -= (feat === 6 ? .017 : .013) * m;
          vAo -= (feat === 6 ? .28 : .20) * m;
        }
        if (feat === 4 && Math.abs(sa) < .65) {
          rad += .012 * Math.cos(a * 1.3);
          vAo += .05 * Math.cos(a * 1.3);
        }
        if (feat === 5 && Math.abs(sa) > .24 && Math.abs(sa) < .70) {
          rad += .010;
          vAo += .05;
        }
        if (feat === 1 && Math.abs(sa) < .28) vAo -= .10;
      }
      r.push([(cx + ca * rad) * u, y * u, (-sa * rz) * u]);
      aRow.push(Math.max(.64, Math.min(1.08, vAo)));
    }
    rings.push(r);
    faceAo.push(aRow);
  }
  sculptRings(s, rings, p.flesh, true, true, 1.02, faceAo);

  // Classical straight nose bridge, tip, nostril wings, carved eyelids, pigmented irises/brows and parted lips.
  sculptTube(s, [
    st(u, .112, headY + .114, 0, .010, .011),
    st(u, .127, headY + .068, 0, .009, .011),
    st(u, .131, headY + .046, 0, .011, .013),
  ], p.flesh, 6, false, true, 1.05);
  for (const side of [-1, 1] as const) {
    ball(s, pt(u, .118, headY + .044, side * .011), .007 * u, .006 * u, .007 * u, p.flesh, 5);
    ball(s, pt(u, .100, headY + .084, side * .031), .010 * u, .008 * u, .014 * u, p.flesh, 6);
    ball(s, pt(u, .108, headY + .084, side * .031), .005 * u, .006 * u, .007 * u, p.hair, 6);
    sculptTube(s, [
      st(u, .105, headY + .092, side * .017, .005),
      st(u, .111, headY + .096, side * .031, .005),
      st(u, .102, headY + .089, side * .047, .004),
    ], p.flesh, 5, false, false, 1.04);
    sculptTube(s, [
      st(u, .109, headY + .111, side * .016, .0035),
      st(u, .114, headY + .115, side * .034, .0038),
      st(u, .104, headY + .108, side * .053, .0032),
    ], p.hair, 5, false, false, .94);
  }
  sculptTube(s, [
    st(u, .106, headY + .023, -.021, .006),
    st(u, .119, headY + .025, 0, .007),
    st(u, .106, headY + .023, .021, .006),
  ], p.flesh, 5, false, false, .88);
  sculptTube(s, [
    st(u, .104, headY + .014, -.018, .006),
    st(u, .117, headY + .013, 0, .007),
    st(u, .104, headY + .014, .018, .006),
  ], p.flesh, 5, false, false, 1.02);

  // Unified wavy cranial hair volume + tiered Libyan corkscrew locks cascading onto both shoulders.
  const hairRows: readonly (readonly [number, number, number, number])[] = [
    [headY - .14, .02, -.11, .132],
    [headY - .04, .01, -.12, .130],
    [headY + .06, .03, -.12, .124],
    [headY + .13, .10, -.11, .114],
    [headY + .18, .09, -.09, .094],
    [headY + .20, .04, -.04, .048],
  ];
  const hairRings: V3[][] = [];
  const hairAo: number[][] = [];
  for (let rIdx = 0; rIdx < hairRows.length; rIdx++) {
    const [y, xf, xb, rz] = hairRows[rIdx]!;
    const r: V3[] = [];
    const aRow: number[] = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const cut = rIdx < 3 && ca > .1 ? (ca - .1) * .08 : 0;
      const wv = Math.sin(a * 10 + rIdx * .7);
      const wave = wv * .010;
      const x = ca >= 0 ? (xf - cut + wave) * ca : (xb - wave * .5) * (-ca);
      r.push([x * u, y * u, -sa * (rz + wave * .4) * u]);
      aRow.push(Math.max(.74, Math.min(1.08, 1 + wv * .14)));
    }
    hairRings.push(r);
    hairAo.push(aRow);
  }
  sculptRings(s, hairRings, p.hair, true, true, .95, hairAo);
  for (const side of [-1, 1] as const) {
    for (const [dx, dz, len, phase] of [[.046, .084, .23, 0], [.018, .106, .27, 1.4], [-.015, .118, .25, 2.8]] as const) {
      sculptTube(s, [
        st(u, dx, headY + .125, side * dz, .018),
        st(u, dx + .012 + Math.sin(phase) * .006, headY + .04, side * (dz + .014), .020),
        st(u, dx + .022 - Math.sin(phase) * .006, headY - len * .45, side * (dz + .024), .019),
        st(u, dx + .034, headY - len, side * (dz + .032), .014),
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
