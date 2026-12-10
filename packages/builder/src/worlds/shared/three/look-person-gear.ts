// What a person carries or wears over their clothes: bags, a backpack, a briefcase, a cane, a scarf. Each is a shared
// part fitted to a build (look-person-traits.ts frameOf). Things held in a hand sit on the arm, past the walk's arm
// line, so they swing with it; a backpack and a scarf stay on the body.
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
    if (near) m.box(.03, y + .16, z, .07, .025, .016, metal);
    return;
  }
  // A shoulder bag or tote hangs from the left shoulder at the hip, outside the arm.
  const z = -(f.armZ + f.armR + .03), tote = bag === "tote";
  m.box(-.01, tote ? Math.max(.34, seated ? seatContact(f) : 0) : .4, z, tote ? .16 : .13, tote ? .19 : .12, .045, tote ? accent : leather);
  if (near) {
    m.box(-.01, tote ? .53 : .52, z, .012, tote ? .22 : .24, .012, tote ? accent : strap);
    if (!tote) m.box(-.01, .74, -f.shoulder * .6, .012, .02, f.shoulder * .9 + f.armR, strap);
  }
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
  shell(m, "y", [[-.006, .75, 0, f.depth * 1.02, f.shoulder * .9], [-.006, .785, 0, f.depth * .9, f.shoulder * .76],
    [-.006, .82, 0, f.depth * .66, f.shoulder * .56]], paint, near ? 12 : 6, .8);
  m.box(f.depth * 1.08 + f.belly * .4 + .01, .58, .03, .022, .19, .045, paint);
}
