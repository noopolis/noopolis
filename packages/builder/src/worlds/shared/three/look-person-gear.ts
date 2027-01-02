// What a person carries or wears over their clothes: bags, a backpack, a briefcase, a cane, a scarf. Each is a shared
// part fitted to a build (look-person-traits.ts frameOf). Things held in a hand sit on the arm, past the walk's arm
// line, so they swing with it; a backpack and a scarf stay on the body.
import { tube } from "./look-tube.ts";
import { accent, limb, shell, tinted, type MeshSink } from "./look-kit.ts";
import type { Point } from "../layout/index.ts";
import { surfaceLight } from "./robot-body-geometry.ts";
import type { Bag, Frame } from "./look-person-traits.ts";

const leather = "#4a3324", strap = "#2c2622", wood = "#6b4a2e", metal = "#b9b4ab";

/** A bag of a kind on a body of a frame: on the back, over the left shoulder, or in the right hand. Seated, every bag
 * stands flat on the floor beside the feet, clear of the seat back and thighs. */
export function drawBag(m: MeshSink, f: Frame, bag: Exclude<Bag, "none">, near: boolean, seated = false): void {
  if (seated) { drawSeatedBag(m, f, bag, near); return; }
  const sides = near ? 10 : 5;
  if (bag === "backpack") {
    const x = -f.depth - f.belly * .2 - .055;
    shell(m, "y", [[x, .5, 0, .05, f.chest * .8], [x - .006, .6, 0, .058, f.chest * .86], [x, .72, 0, .045, f.chest * .78]], accent, sides, .6);
    if (near) {
      m.box(x - .05, .52, 0, .02, .09, f.chest * 1.1, accent);
      for (const side of [-1, 1]) m.box(-f.depth * .4, .5, side * f.chest * .55, f.depth * 1.6, .28, .016, strap);
    }
    return;
  }
  if (bag === "briefcase") {
    const z = f.armZ + .004;
    m.box(.03, .2, z, .2, .16, .045, leather);
    m.box(.03, .36, z, .07, .047, .016, metal);
    return;
  }
  // A shoulder bag or tote hangs from the left shoulder at the hip, outside the arm.
  const z = -(f.armZ + f.armR + .03), tote = bag === "tote";
  m.box(-.01, tote ? .34 : .4, z, tote ? .16 : .13, tote ? .19 : .12, .045, tote ? accent : leather);
  const paint = tote ? accent : strap, grip = -f.armZ;
  for (const side of [-1, 1]) {
    const start = -.01 + side * .054, end = -.01 + side * .022;
    m.face([[start, .51, z], [start + .014, .51, z], [end + .014, .758, grip], [end, .758, grip]], paint);
  }
  if (near) m.box(-.003, .751, grip, .063, .011, .015, paint);
}

/** A seated rider's bag standing flat on the floor beside the right/left foot, clear of the seat back and bulkhead. */
export function drawSeatedBag(m: MeshSink, f: Pick<Frame, "legZ" | "legR">, bag: Exclude<Bag, "none">, near: boolean): void {
  const z = -(f.legZ + f.legR + .046), x = .21;
  if (bag === "backpack") {
    m.box(x, 0, z, .11, .21, .085, accent);
    if (near) m.box(x + .05, .03, z, .02, .11, .068, accent);
    return;
  }
  if (bag === "briefcase") {
    m.box(x, 0, -z, .17, .15, .045, leather);
    if (near) m.box(x, .15, -z, .065, .036, .014, metal);
    return;
  }
  const tote = bag === "tote";
  m.box(x, 0, z, tote ? .14 : .12, tote ? .17 : .12, .052, tote ? accent : leather);
  if (near) m.box(x, tote ? .17 : .12, z, .055, .035, .014, tote ? accent : strap);
}

/** A walking cane in the right hand, its tip on the ground ahead of the foot. */
export function drawCane(m: MeshSink, f: Frame, near: boolean): void {
  const z = f.armZ + .002;
  limb(m, [.03, .41, z, .012], [.1, .008, z, .01], wood, near ? 8 : 4);
  if (near) limb(m, [-.01, .43, z, .012], [.05, .43, z, .012], wood, 8);
}

/** A scarf around the neck with its ends down the chest: in the accent colour, or the shirt's over a coat. */
export function drawScarf(m: MeshSink, f: Frame, overCoat: boolean, near: boolean): void {
  const paint = overCoat ? tinted : accent;
  // Near, the head is an adult's size (look-person-head.ts headOf), so the scarf wraps lower and clear of the chin.
  shell(m, "y", near ? [[-.006, .75, 0, f.depth * 1.02, f.shoulder * .9], [-.006, .78, 0, f.depth * .88, f.shoulder * .72],
    [-.008, .805, 0, f.depth * .6, f.shoulder * .5]] : [[-.006, .75, 0, f.depth * 1.02, f.shoulder * .9], [-.006, .785, 0, f.depth * .9, f.shoulder * .76],
    [-.006, .82, 0, f.depth * .66, f.shoulder * .56]], paint, near ? 16 : 6, .8);
  const front = f.depth * 1.08 + f.belly * .4 + .01;
  if (!near) { m.box(front, .58, .03, .022, .19, .045, paint); return; }
  // Near, the two ends hang from the knot as soft flat tails.
  tube(m, [[f.depth * .7, .79, .012, .02], [front, .72, .026, .022], [front + .002, .64, .03, .021], [front, .57, .032, .02]], paint, 10, .32, 1, [1, 0, 0]);
  tube(m, [[f.depth * .7, .785, -.006, .018], [front - .004, .72, .006, .02], [front - .004, .66, .01, .019]], paint, 10, .32, .9, [1, 0, 0]);
}

const canopy = "#2e4a7a", shaft = "#2a2522";

/** An umbrella in the right hand: open over the head in the rain, else furled and hanging by the leg. The open one is
 * held close to the body, inside the walk's arm line, so it bobs with the walker instead of swinging. */
export function drawUmbrella(m: MeshSink, f: Frame, open: boolean, near: boolean): void {
  const sides = near ? 14 : 7;
  if (!open) {
    const z = f.armZ + .004;
    limb(m, [.03, .42, z, .01], [.1, .01, z, .007], shaft, near ? 6 : 4);
    limb(m, [.045, .34, z, .026], [.09, .09, z, .01], canopy, near ? 8 : 5);
    return;
  }
  const top = f.headY + f.headR[1] + .2, z = f.tune - .02;
  limb(m, [.06, .5, z, .01], [.02, top + .02, 0, .009], shaft, near ? 6 : 4);
  shell(m, "y", [[.02, top - .1, 0, .5, .5], [.02, top - .02, 0, .36, .36], [.02, top + .03, 0, .14, .14], [.02, top + .045, 0, .02, .02]], canopy, sides, .9);
  m.oval(.02, top - .1, 0, .5, .5, canopy, sides);
}

const apron = "#efe9de", apronTie = "#d8d0c2";

/** A short waist apron tied round the waist. The cloth wraps the front of the hips from side to side and falls over the
 * thighs, close in front of them, so from the side it follows the body instead of standing off it as a board; close up
 * a pocket sits on it and the tie's bow at the back. */
export function drawApron(m: MeshSink, f: Frame, near: boolean): void {
  const cols = near ? 10 : 5, wrap = 1.2, round = .8, thigh = f.legR * 1.2;
  // Rows from the hem up: height, reach ahead of the body's middle, half width.
  const rows: readonly (readonly [number, number, number])[] = [
    [.27, thigh + .022, f.legZ + thigh + .012], [.36, Math.max(thigh + .02, f.depth * .92 + .012), f.hip * .98 + .01],
    [.42, f.depth + .014, f.hip + .012], [.46, f.depth + f.belly * .6 + .012, f.waist + .012],
  ];
  const at = (row: readonly [number, number, number], a: number): Point => {
    const c = Math.cos(a), s = Math.sin(a);
    return [row[1] * Math.sign(c) * Math.abs(c) ** round, row[0], row[2] * Math.sign(s) * Math.abs(s) ** round];
  };
  for (let r = 1; r < rows.length; r++) for (let j = 0; j < cols; j++) {
    const a = -wrap + 2 * wrap * j / cols, b = -wrap + 2 * wrap * (j + 1) / cols;
    const low = rows[r - 1]!, up = rows[r]!, sj = at(low, a), sk = at(low, b), ek = at(up, b), ej = at(up, a);
    m.face([sj, sk, ek, ej], apron, surfaceLight(sj, sk, ek));
  }
  // The waist band, tied all round.
  shell(m, "y", [[0, .45, 0, f.depth + f.belly * .6 + .016, f.waist + .016], [0, .482, 0, f.depth + f.belly * .6 + .014, f.waist + .014]],
    apronTie, near ? 12 : 6, round);
  if (!near) return;
  const pocket = rows[1]![1] + .004;
  m.box(pocket, .33, f.hip * .35, .008, .06, f.hip * .5, apronTie);
  m.box(-f.depth - .012, .43, 0, .016, .05, .05, apronTie);
}
