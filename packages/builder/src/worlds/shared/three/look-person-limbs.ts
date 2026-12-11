// A person's limbs close up, in the person frame (look-person-traits.ts): legs with calves and knees, shoes with
// soles, toe caps and laces, arms with elbows and cuffs, and hands with a palm, four fingers and a thumb. Same slots
// and the same joints as the plain body (look-person-body.ts), so the walk moves them alike and nothing jumps when a
// body comes close enough to swap. Arms stay past `tune` and legs below the hips, as the gait needs.
import { ball, lower, shell, shin, shoes, skin, sleeve, type Material, type MeshSink } from "./look-kit.ts";
import { tube, type TubePoint } from "./look-tube.ts";
import type { Frame, Garment } from "./look-person-traits.ts";

const lace = "#ece6da";
const legSides = 18, armSides = 16;

/** A shoe at x, z: sole, heel, upper, toe cap and laces. */
export function closeShoe(m: MeshSink, f: Frame, x: number, z: number): void {
  const r = f.legR;
  shell(m, "x", [[x - .056, .011, z, r * .74, .011], [x - .045, .012, z, r * .98, .012], [x + .03, .012, z, r * 1.08, .012],
    [x + .09, .012, z, r * .9, .012], [x + .108, .012, z, r * .52, .01]], shoes, 14, .75, .55);
  shell(m, "x", [[x - .054, .034, z, r * .7, .022], [x - .044, .042, z, r * .94, .03], [x - .005, .044, z, r * 1.02, .032],
    [x + .04, .037, z, r * 1.02, .025], [x + .08, .03, z, r * .88, .018], [x + .1, .026, z, r * .55, .012]], shoes, 16, .8);
  shell(m, "y", [[x - .03, .05, z, .036, r * .86], [x - .028, .075, z, r * .9, r * .84]], shoes, 14, .85, .9);
  for (let i = 0; i < 3; i++) {
    const at = x + .012 + i * .015, y = .068 - i * .007;
    tube(m, [[at, y, z - r * .5, .0035], [at + .002, y + .003, z, .0035], [at, y, z + r * .5, .0035]], lace, 5);
  }
}

/** A standing leg: shin and calf, knee, thigh. Trouser legs get a seam down the outside and creases behind the knee. */
export function closeLeg(m: MeshSink, f: Frame, side: number, garment: Garment): void {
  const r = f.legR, z = side * f.legZ, skirted = garment === "dress" || garment === "skirt", thighs: Material = skirted ? shin : lower;
  closeShoe(m, f, 0, z);
  shell(m, "y", [[.004, .062, z, r * .7, r * .68], [-.001, .1, z, r * .76, r * .74], [-.008, .16, z, r * .96, r * .9],
    [-.008, .2, z, r * 1.0, r * .93], [-.002, .24, z, r * .86, r * .84], [.004, .275, z, r * .9, r * .88]], shin, legSides, .85);
  shell(m, "y", [[.004, .27, z, r * .92, r * .9], [.004, .31, z, r * 1.04, r * .98], [.001, .37, z, r * 1.17, r * 1.1],
    [-.004, .45, z, r * 1.26, r * 1.18]], thighs, legSides, .85);
  if (skirted) return;
  // A crease or two behind the knee and the outside seam, in the trousers' own colour, a shade darker.
  for (const y of [.262, .282]) shell(m, "y", [[-.006, y - .004, z, r * .93, r * .91], [-.006, y + .004, z, r * .95, r * .93]], shin, legSides, .85, .84);
  tube(m, [[0, .28, z + side * r * .99, .0022], [-.002, .37, z + side * r * 1.14, .0022], [-.004, .445, z + side * r * 1.21, .0022]], thighs, 4, 1, .7);
}

/** A seated leg: thigh along the seat, knee, shin down to the shoe. */
export function closeSeatedLeg(m: MeshSink, f: Frame, side: number, garment: Garment): void {
  const r = f.legR, z = side * f.legZ, thighs: Material = garment === "dress" || garment === "skirt" ? shin : lower;
  tube(m, [[-.03, .425, z, r * 1.24], [.06, .42, z, r * 1.2], [.16, .414, z, r * 1.08], [.235, .412, z, r * .98], [.268, .408, z, r * .86]],
    thighs, legSides, .86);
  ball(m, .256, .418, z, r * .9, r * .88, r * .86, thighs, legSides);
  tube(m, [[.262, .43, z, r * .9], [.256, .37, z, r * .96], [.248, .3, z, r * 1.0], [.254, .2, z, r * .82], [.26, .11, z, r * .72],
    [.262, .062, z, r * .68]], shin, legSides);
  closeShoe(m, f, .25, z);
}

/** A hand hanging at the side (palm toward the body) or resting on the lap (palm down). */
export function closeHand(m: MeshSink, f: Frame, side: number, resting: boolean): void {
  const k = f.armR / .04, z = side * f.armZ, inward = -side;
  if (!resting) {
    const y = .43 - (1 - k) * .01;
    ball(m, .026, y, z, .022 * k, .033 * k, .013 * k, skin, 12);
    [.85, 1, .95, .78].forEach((length, i) => {
      const x = .026 + (i - 1.5) * .0105 * k, l = length * k, top = y - .028 * k;
      tube(m, [[x, top + .006, z, .0056 * k], [x + .002, top - .02 * l, z + inward * .001, .0052 * k],
        [x + .006, top - .038 * l, z + inward * .003, .0046 * k], [x + .009, top - .05 * l, z + inward * .005, .0036 * k]], skin, 7);
    });
    tube(m, [[.034, y + .006, z + inward * .009, .0062 * k], [.046, y - .012, z + inward * .013, .0056 * k],
      [.052, y - .028, z + inward * .012, .0046 * k]], skin, 7);
    return;
  }
  const x = .232, y = .462;
  ball(m, x, y, z, .03 * k, .012 * k, .022 * k, skin, 12);
  [.85, 1, .95, .78].forEach((length, i) => {
    const at = z + (i - 1.5) * .0098 * k * side, l = length * k;
    tube(m, [[x + .022 * k, y + .002, at, .0054 * k], [x + .022 * k + .02 * l, y, at, .005 * k],
      [x + .022 * k + .036 * l, y - .007, at, .0044 * k], [x + .022 * k + .044 * l, y - .014, at, .0036 * k]], skin, 7);
  });
  tube(m, [[x + .008, y + .002, z + inward * .02 * k, .006 * k], [x + .026, y - .002, z + inward * .028 * k, .0054 * k],
    [x + .04, y - .006, z + inward * .028 * k, .0046 * k]], skin, 7);
}

// A sleeve's cuff or hem: a band a touch wider than the arm, a shade darker at its edge.
function band(m: MeshSink, at: readonly [number, number, number], r: number, paint: Material, axis: readonly [number, number, number]): void {
  const [x, y, z] = at, [dx, dy, dz] = axis;
  tube(m, [[x - dx * .006, y - dy * .006, z - dz * .006, r], [x + dx * .006, y + dy * .006, z + dz * .006, r]], paint, armSides, 1, .86);
}

/** An arm: shoulder, upper arm in the garment's top, forearm in the sleeve, cuff, wrinkles at the elbow, and the hand. */
export function closeArm(m: MeshSink, f: Frame, side: number, top: Material, seated: boolean, shortSleeve: boolean): void {
  const r = f.armR, z = side * f.armZ;
  // The sleeve starts inside the trunk and rounds over the shoulder into the arm, so no cap or seam shows on top.
  const shoulder: TubePoint[] = [[-.006, .742, z - side * r * 1.6, r * .55], [-.006, .737, z - side * r * .75, r * .86], [-.006, .716, z - side * r * .1, r * .98]];
  if (seated) {
    tube(m, [...shoulder, [-.003, .68, z, r * .98], [.012, .6, z, r * .9], [.02, .58, z, r * .86]], top, armSides);
    tube(m, [[.012, .575, z, r * .86], [.07, .54, z, r * .84], [.15, .5, z, r * .74], [.205, .472, z, r * .64]], sleeve, armSides);
    band(m, [.2, .474, z], r * .7, sleeve, [.9, -.43, 0]);
    closeHand(m, f, side, true);
    return;
  }
  tube(m, [...shoulder, [-.004, .68, z, r * .99], [0, .645, z, r * .93], [.004, .605, z, r * .86]], top, armSides);
  if (shortSleeve) band(m, [.004, .61, z], r * .95, top, [0, 1, 0]);
  tube(m, [[.004, .615, z, r * .86], [.01, .56, z, r * .84], [.016, .5, z, r * .74], [.02, .468, z, r * .66]], sleeve, armSides);
  if (!shortSleeve) {
    for (const y of [.598, .618]) band(m, [.005, y, z], r * .875, sleeve, [0, 1, 0]);
    band(m, [.02, .47, z], r * .7, sleeve, [0, 1, 0]);
  }
  closeHand(m, f, side, false);
}

/** The neck from the collar up into the head. */
export function closeNeck(m: MeshSink, f: Frame, chin: number): void {
  const r = f.legR * .8;
  tube(m, [[-.01, .77, 0, r * 1.1], [-.006, .8, 0, r], [-.002, chin, 0, r * .96], [.002, chin + .03, 0, r * .9]], skin, 16);
}
