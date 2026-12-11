// A person's torso close up, in the person frame (look-person-traits.ts): a rounded chest, waist and hips, and the
// garment's own make: collars, plackets and buttons, pockets, side seams, ribbed hems, a hood, lapels, and skirts and
// coat tails that hang in folds. Same slots as the plain body (look-person-body.ts): the shirt is the instance paint,
// so a crowd of colourways shares each model. Everything stays inside `tune`, so the walk leaves it on the body.
import { accent, lower, shell, tinted, type Material, type MeshSink, type Section } from "./look-kit.ts";
import { folded, tube } from "./look-tube.ts";
import { closeArm, closeLeg, closeNeck, closeSeatedLeg } from "./look-person-limbs.ts";
import { headOf } from "./look-person-head.ts";
import type { Age, Frame, Garment } from "./look-person-traits.ts";

const belt = "#3a2c22", buckle = "#b9a26a", button = "#2a2522", string = "#ece6da";
const sides = 24;

/** The paints of a garment: the torso and upper arms, a skirt (and in what), coat tails. */
export function garmentPaints(garment: Garment): { top: Material; skirt: Material | null; tail: Material | null } {
  if (garment === "jacket") return { top: accent, skirt: null, tail: null };
  if (garment === "coat") return { top: accent, skirt: null, tail: accent };
  if (garment === "dress") return { top: tinted, skirt: tinted, tail: null };
  if (garment === "skirt") return { top: tinted, skirt: lower, tail: null };
  return { top: tinted, skirt: null, tail: null };
}

// The front of the torso at a height, for what lies on it (buttons, pockets, a placket).
const frontAt = (f: Frame, y: number, grow: number): number => {
  const t = Math.max(0, Math.min(1, (y - .455) / .215));
  return (f.depth + grow) * (1 - t) + (f.depth * 1.08 + f.belly * .4 + grow) * t + f.belly * .4 * Math.sin(Math.PI * t) * .8;
};

// Skirts, dresses and coat tails hang from the waist in folds, inside the arms so the walk keeps them on the body.
function hangs(m: MeshSink, f: Frame, paint: Material, hem: number, seated: boolean): void {
  const out = (w: number): number => Math.min(w, f.tune - .014);
  if (seated) {
    shell(m, "x", [[-.04, .43, 0, out(f.hip + .03), .05], [.12, .43, 0, out(f.hip + .045), .05], [.27, .42, 0, out(f.hip + .05), .045]], paint, 16, .85);
    folded(m, [[.27, .44, 0, .012, out(f.hip + .05), .03], [.275, .36, 0, .03, out(f.hip + .06), .08]], paint, 32, 7, .85);
    return;
  }
  folded(m, [[.008, hem, 0, f.depth + .055, out(f.hip + .065), .07], [.004, (hem + .4) / 2, 0, f.depth + .04, out(f.hip + .045), .045],
    [0, .4, 0, f.depth + .028, out(f.hip + .028), .02], [0, .5, 0, f.depth + .012, out(f.waist + .012), 0]], paint, 48, 8, .88);
  // The hem's underside, so the inside of a lifted hem never shows the sky.
  shell(m, "y", [[.008, hem + .002, 0, f.depth + .03, out(f.hip + .03)], [.008, hem + .004, 0, f.depth + .05, out(f.hip + .06)]], paint, 24, .88, .55);
}

/** The torso and the garment worn over it, standing or seated. */
export function closeTorso(m: MeshSink, f: Frame, garment: Garment, seated: boolean): void {
  const { top, skirt, tail } = garmentPaints(garment), open = garment === "jacket" || garment === "coat";
  const grow = open ? .01 : 0, front = f.depth * 1.08 + f.belly * .4 + grow;
  // Hips and seat in the lower clothes (or the dress), then the trunk in the top.
  shell(m, "y", [[-.004, .372, 0, f.depth * .82, f.hip * .9], [-.006, .41, 0, f.depth * .98, f.hip * .99], [0, .45, 0, f.depth + .002, f.hip],
    [0, .478, 0, f.depth + .004, f.hip * .98]], skirt ?? lower, sides, .82);
  const trunk: Section[] = [
    [0, .455, 0, f.depth + .006 + grow, f.waist + .004 + grow], [f.belly * .4, .51, 0, f.depth + f.belly * .7 + grow, f.waist * .99 + f.belly * .3 + grow],
    [f.belly * .4, .56, 0, f.depth + f.belly + grow, f.waist * 1.0 + f.belly * .3 + grow],
    [f.belly * .2 + .003, .62, 0, f.depth * 1.04 + f.belly * .7 + grow, f.waist * 1.06 + (f.chest - f.waist) * .4 + grow],
    [.006, .67, 0, front, f.chest + grow], [.002, .71, 0, f.depth * 1.06 + grow, f.shoulder * .99 + grow],
    // Sloped shoulders: the trapezius falls from the neck to the arms instead of a flat yoke.
    [-.004, .735, 0, f.depth * .98 + grow, f.shoulder * .96 + grow * .5], [-.006, .758, 0, f.depth * .86, f.shoulder * .8],
    [-.007, .776, 0, f.depth * .66, f.shoulder * .58], [-.008, .792, 0, f.depth * .5, f.shoulder * .42], [-.008, .8, 0, f.depth * .42, f.shoulder * .33],
  ];
  shell(m, "y", trunk, top, sides, .8);
  if (skirt && !seated) hangs(m, f, skirt, garment === "dress" ? .25 : .29, false);
  if (tail && !seated) hangs(m, f, tail, .2, false);
  if ((skirt ?? tail) && seated) hangs(m, f, (skirt ?? tail)!, 0, true);
  // Side seams down the trunk, a shade darker than the cloth.
  for (const side of [-1, 1]) tube(m, [[-.002, .47, side * (f.waist + .006 + grow), .002], [.002, .6, side * (f.waist * 1.03 + f.belly * .3 + .006 + grow), .002],
    [-.004, .72, side * (f.shoulder * .99 + .004 + grow), .002]], top, 4, 1, .72);
  if (!skirt && !tail) {
    shell(m, "y", [[0, .456, 0, f.depth + .009 + grow, f.waist + .009 + grow], [0, .482, 0, f.depth + .01 + grow, f.waist + .01 + grow]], belt, sides, .8);
    m.box(f.depth + .008 + grow, .459, 0, .008, .02, .026, buckle);
  }
  dressOf(m, f, garment, front, grow);
}

// The garment's own make on the torso.
function dressOf(m: MeshSink, f: Frame, garment: Garment, front: number, grow: number): void {
  const collarY = .785;
  switch (garment) {
    case "tee":
      tube(m, ring(f.depth * .6, f.shoulder * .42, collarY + .006, 14), tinted, 6, 1, .82);
      folded(m, [[0, .48, 0, f.depth + .012, f.waist + .012, .03], [0, .5, 0, f.depth + .009, f.waist + .008, .02]], tinted, 48, 9, .8, .92);
      return;
    case "fitted": {
      // Collar points, the placket and its buttons, a breast pocket.
      for (const side of [-1, 1]) m.face([[f.depth * .5, collarY + .012, side * .012], [f.depth * .7, collarY - .03, side * .042],
        [f.depth * .52, collarY - .008, side * .05]], tinted, .95);
      tube(m, ring(f.depth * .62, f.shoulder * .44, collarY + .012, 16), tinted, 6, 1, .9);
      tube(m, [[frontAt(f, .47, 0) + .002, .47, 0, .006], [frontAt(f, .6, 0) + .002, .6, 0, .006], [frontAt(f, .76, 0) - .006, .76, 0, .006]], tinted, 5, .35, .9, [0, 0, 1]);
      for (let i = 0; i < 5; i++) {
        const y = .5 + i * .055;
        m.box(frontAt(f, y, 0) + .004, y, 0, .006, .009, .009, button);
      }
      m.box(frontAt(f, .675, 0) - .002, .64, -f.chest * .48, .008, .05, .045, tinted);
      tube(m, [[frontAt(f, .69, 0) + .003, .688, -f.chest * .48 - .023, .0018], [frontAt(f, .69, 0) + .003, .688, -f.chest * .48 + .023, .0018]], tinted, 4, 1, .7);
      return;
    }
    case "hoodie": {
      shell(m, "y", [[-f.depth * .7, .72, 0, .05, f.shoulder * .6], [-f.depth * .98, .8, 0, .065, f.shoulder * .66], [-f.depth * .9, .86, 0, .05, f.shoulder * .5],
        [-f.depth * .7, .89, 0, .03, f.shoulder * .3]], tinted, 18, .8);
      tube(m, ring(f.depth * .66, f.shoulder * .5, collarY, 16), tinted, 8, 1, .85);
      const pocket = frontAt(f, .54, 0);
      shell(m, "x", [[pocket - .004, .54, 0, f.waist * .78, .042], [pocket + .004, .54, 0, f.waist * .76, .04]], tinted, 12, .55, .9);
      for (const side of [-1, 1]) tube(m, [[frontAt(f, .77, 0), .775, side * .022, .0025], [frontAt(f, .7, 0) + .006, .7, side * .026, .0025],
        [frontAt(f, .64, 0) + .008, .64, side * .024, .0025]], string, 5);
      folded(m, [[0, .465, 0, f.depth + .012, f.waist + .012, .015], [0, .5, 0, f.depth + .011, f.waist + .011, .015]], tinted, 48, 16, .8, .88);
      return;
    }
    case "jacket":
    case "coat": {
      // The shirt under an open front, the lapels laid back on it, buttons and pocket flaps.
      shell(m, "x", [[front - .012, .64, 0, .03, .14], [front - .008, .64, 0, .028, .14]], tinted, 10, .4);
      for (const side of [-1, 1]) {
        m.face([[front + .002, .75, side * .03], [frontAt(f, .62, grow) + .002, .6, side * .01], [frontAt(f, .62, grow) + .002, .62, side * .05],
          [front - .006, .77, side * .07]], accent, 1.06);
        m.box(frontAt(f, .52, grow) - .004, .52, side * f.waist * .62, .012, .012, .05, accent);
      }
      const rows = garment === "coat" ? [.47, .53, .59] : [.5, .56];
      for (const y of rows) m.box(frontAt(f, y, grow) + .004, y, garment === "coat" ? .026 : .006, .006, .011, .011, button);
      if (garment === "coat") shell(m, "y", [[0, .5, 0, f.depth + grow + .006, f.waist + grow + .006], [0, .525, 0, f.depth + grow + .007, f.waist + grow + .007]], accent, sides, .8, .8);
      return;
    }
    case "dress":
      tube(m, ring(f.depth * .58, f.shoulder * .5, collarY - .004, 14), tinted, 6, 1, .84);
      shell(m, "y", [[0, .5, 0, f.depth + .01, f.waist + .01], [0, .512, 0, f.depth + .011, f.waist + .011]], tinted, sides, .8, .82);
      return;
    case "skirt":
      tube(m, ring(f.depth * .6, f.shoulder * .44, collarY + .004, 14), tinted, 6, 1, .84);
      shell(m, "y", [[0, .478, 0, f.depth + .012, f.waist + .014], [0, .5, 0, f.depth + .013, f.waist + .015]], lower, sides, .8, .9);
      return;
  }
}

// A closed ring at a height, as a tube's path: a collar or a neckline.
function ring(rx: number, rz: number, y: number, steps: number): [number, number, number, number][] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = 2 * Math.PI * i / steps;
    return [-.006 + Math.cos(a) * rx, y - Math.max(0, Math.cos(a)) * .012, Math.sin(a) * rz, .005];
  });
}


/** A person's body below the head close up: legs, torso and garment, arms and hands, and the neck. */
export function drawCloseBody(m: MeshSink, f: Frame, garment: Garment, seated: boolean, age: Age, free = false): void {
  const top = garmentPaints(garment).top, h = headOf(age, true);
  for (const side of [-1, 1]) {
    if (seated) closeSeatedLeg(m, f, side, garment);
    else closeLeg(m, f, side, garment);
    // A right arm that holds something is drawn with what it holds (look-person-tray.ts).
    if (!(free && side > 0 && !seated)) closeArm(m, f, side, top, seated, garment === "tee");
  }
  closeTorso(m, f, garment, seated);
  closeNeck(m, f, h.y - h.ry * .7);
}
