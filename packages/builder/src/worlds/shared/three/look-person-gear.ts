// What a person carries or wears over their clothes: bags, a backpack, a briefcase, a cane, a scarf. Each is a shared
// part fitted to a build (look-person-traits.ts frameOf). Things held in a hand sit on the arm, past the walk's arm
// line, so they swing with it; a backpack and a scarf stay on the body.
import { tube } from "./look-tube.ts";
import { accent, limb, shell, tinted, type MeshSink } from "./look-kit.ts";
import { seatContact, type Bag, type Frame } from "./look-person-traits.ts";

const leather = "#4a3324", strap = "#2c2622", wood = "#6b4a2e", metal = "#b9b4ab";

/** A bag of a kind on a body of a frame: on the back, over the left shoulder, or in the right hand. Seated, a bag
 * rests on the seat beside the hip, and a briefcase stands on it by the right leg. */
export function drawBag(m: MeshSink, f: Frame, bag: Exclude<Bag, "none">, near: boolean, seated = false): void {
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
    const z = f.armZ + .004, y = seated ? seatContact(f) : .2;
    m.box(.03, y, z, .2, .16, .045, leather);
    m.box(.03, y + .16, z, .07, .047, .016, metal);
    return;
  }
  // A shoulder bag or tote hangs from the left shoulder at the hip, outside the arm.
  const z = -(f.armZ + f.armR + .03), tote = bag === "tote";
  m.box(-.01, tote ? Math.max(.34, seated ? seatContact(f) : 0) : .4, z, tote ? .16 : .13, tote ? .19 : .12, .045, tote ? accent : leather);
  const paint = tote ? accent : strap, grip = -f.armZ;
  for (const side of [-1, 1]) {
    const start = -.01 + side * .054, end = -.01 + side * .022;
    m.face([[start, .51, z], [start + .014, .51, z], [end + .014, .758, grip], [end, .758, grip]], paint);
  }
  if (near) m.box(-.003, .751, grip, .063, .011, .015, paint);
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

/** A short waist apron: its band round the front of the waist and the cloth down over the thighs, a pocket close up. */
export function drawApron(m: MeshSink, f: Frame, near: boolean): void {
  const front = f.depth + f.belly * .6 + .012, wide = f.waist * 2.05;
  m.box(front - .004, .45, 0, .022, .035, wide, apronTie);
  m.box(front, .3, 0, .012, .155, wide * .92, apron);
  if (near) m.box(front + .008, .36, f.waist * .3, .006, .055, wide * .34, apronTie);
}
