// What a person holds or puts by in a room, in the people look's standing frame (x ahead, y up, +z the right side):
// a tray carried at the waist on the right hand, the arm bent under it, and the coat and bag left on the chair behind a
// seated guest. The tray part does not swing with the walk (its arm stays bent under it); both are shared parts.
import { croissant } from "../layout/index.ts";
import { accent, ball, limb, skin, sleeve, tinted, trim, type MeshSink } from "./look-kit.ts";
import { seatContact, type Bag, type Frame, type Garment, type Hat } from "./look-person-traits.ts";

const tray = "#3b3634", rim = "#8d857c", china = "#f4efe6", coffee = "#5a3622", water = "#cfe2ea", leather = "#4a3324";

/** Where the hand under a tray holds it: ahead of the hip at the waist. */
export const TRAY_HAND = Object.freeze({ x: .2, y: .55 });

/** The right arm bent at the elbow with the hand flat under a round tray at the waist; on it a cup on its saucer and a
 * glass of water, or the empty cup and glass going back to the counter. */
export function drawTray(m: MeshSink, f: Frame, garment: Garment, full: boolean, near: boolean): void {
  const z = f.armZ, r = f.armR, sides = near ? 10 : 6, top = garment === "coat" || garment === "jacket" ? accent : tinted;
  const { x: hx, y: hy } = TRAY_HAND, elbow: [number, number, number] = [.0, .57, z + .005];
  limb(m, [-.006, .76, z, r], [elbow[0], elbow[1], elbow[2], r * .9], top, sides);
  limb(m, [elbow[0], elbow[1], elbow[2], r * .86], [hx - .02, hy, z - .01, r * .72], sleeve, sides);
  ball(m, hx, hy + .005, z - .015, r * .95, r * .55, r * .9, skin, sides);
  drawTrayOnly(m, z, full, near);
}

export function drawTrayOnly(m: MeshSink, z: number, full: boolean, near: boolean): void {
  const { x: hx, y: hy } = TRAY_HAND;
  // The tray rests on the palm, its middle a little inside the hand so it balances over the forearm.
  const tx = hx + .03, ty = hy + .02, tz = z - .05, radius = .14, round = near ? 18 : 10;
  m.oval(tx, ty, tz, radius, radius, tray, round);
  m.oval(tx, ty + .008, tz, radius * .93, radius * .93, rim, round);
  m.oval(tx, ty + .009, tz, radius * .88, radius * .88, tray, round);
  // A cup on its saucer and a glass of water beside it.
  const cx = tx + .03, cz = tz - .03;
  m.oval(cx, ty + .01, cz, .045, .045, china, near ? 12 : 6);
  m.box(cx, ty + .012, cz, .05, .05, .05, china);
  if (full) m.box(cx, ty + .058, cz, .042, .004, .042, coffee);
  if (full) croissant(m, tx - .052, ty + .01, tz - .042, .51);
  m.box(tx - .06, ty + .01, tz + .05, .035, full ? .075 : .06, .035, water);
}

/** A seated guest's coat hung over the chair back behind them, their hat on the chair back's post and their bag
 * hanging from it, or a backpack leaning on the chair leg; coat and hat in the accent colour they are worn in. */
export function drawPutBy(m: MeshSink, f: Frame, put: { coat: boolean; bag: Bag; hat?: Hat }, near: boolean): void {
  const { coat, bag, hat } = put, seat = seatContact(f), back = -f.depth - f.belly * .3 - .075, width = f.shoulder * 2.1;
  if (hat === "brim" || hat === "flatcap") {
    // Set crown up on the post at the chair back's top corner, opposite the bag.
    const x = back - .02, y = seat + .3, z = width * .5, brim = hat === "brim", sides = near ? 12 : 6;
    m.oval(x, y, z, brim ? .1 : .075, brim ? .11 : .075, accent, sides);
    m.box(x - (brim ? 0 : .01), y, z, brim ? .12 : .13, brim ? .08 : .045, brim ? .13 : .12, accent);
    if (near && brim) m.box(x, y + .008, z, .122, .018, .132, trim);
  }
  if (coat) {
    // Folded over the top rail, down the back of the chair to below the seat, the sleeves hanging at its sides.
    m.box(back - .02, seat + .27, 0, .09, .03, width, accent);
    m.box(back - .055, seat - .1, 0, .025, .38, width * .96, accent);
    if (near) for (const side of [-1, 1]) m.box(back - .06, seat - .16, side * width * .44, .03, .3, .05, accent);
  }
  if (bag === "none") return;
  if (bag === "backpack") {
    m.box(back - .02, 0, -f.shoulder * 1.25, .12, .24, .2, accent);
    if (near) m.box(back + .045, .04, -f.shoulder * 1.25, .02, .14, .16, accent);
    return;
  }
  // A shoulder bag, tote or briefcase hangs by its strap from the chair back's corner.
  const z = -width * .5, low = seat - .02, tote = bag === "tote";
  m.box(back - .1, low, z, .05, tote ? .2 : .13, tote ? .16 : .14, tote ? accent : leather);
  if (near) m.box(back - .08, low + (tote ? .2 : .13), z, .012, seat + .27 - low - (tote ? .2 : .13), .012, tote ? accent : leather);
}
