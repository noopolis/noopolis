// Hair, hats and beards from afar: a few plain lofts and lumps per style, light enough for a crowd of thousands.
// Close up they are drawn over the skull instead (look-person-hair.ts).
import { accent, ball, hair, limb, shell, trim, type Material, type MeshSink, type Section } from "./look-kit.ts";
import { front, headOf, level, profile, type Head } from "./look-person-head.ts";
import type { Age, Beard, HairStyle, Hat } from "./look-person-traits.ts";

/** The styles the far crowd draws in. */
export type FarHair = "fringe" | "buzz" | "headscarf" | "afro" | "short" | "sidepart" | "spiky" | "curly" | "bob" | "long" | "ponytail" | "bun" | "braids" | "locs";
export type FarBeard = "mustache" | "goatee" | "full";

/** The far style a hair style draws as, none for a bald head. */
export const farHair = (style: HairStyle): FarHair | undefined => style === "bald" ? undefined : style === "balding" ? "fringe" : style;
/** The far beard a beard draws as; stubble does not show from afar. */
export const farBeard = (beard: Beard): FarBeard | undefined =>
  beard === "moustache" ? "mustache" : beard === "beard" ? "full" : beard === "none" || beard === "stubble" ? undefined : beard;

// A cap of hair or cloth over the head from ring t0 up, grown by a share of the head.
function cap(m: MeshSink, h: Head, t0: number, grow: number, paint: Material, near: boolean, back = 0): void {
  const rings = profile.filter(([t]) => t >= t0 - .001 || t === 1);
  const first: Section = [h.x - back, level(h, t0), 0, h.rx * (1 + grow), h.rz * (1 + grow)];
  shell(m, "y", [first, ...rings.filter(([t]) => t > t0).map(([t, dx, dz]): Section =>
    [h.x + (.5 - t) * .02 - back * (1 - t), level(h, t) + (t === 1 ? h.ry * grow : 0), 0, h.rx * dx * (1 + grow), h.rz * dz * (1 + grow)])],
  paint, near ? 14 : 7, .85);
}

// Hair behind the head, from ring t0 at the nape up to the crown.
const backHair = (m: MeshSink, h: Head, t0: number, paint: Material, near: boolean, width = 1.06): void =>
  shell(m, "y", [[h.x - h.rx * .4, level(h, t0), 0, h.rx * .62, h.rz * width * .9], [h.x - h.rx * .3, level(h, .55), 0, h.rx * .78, h.rz * width],
    [h.x - h.rx * .2, level(h, .85), 0, h.rx * .7, h.rz * width * .92]], paint, near ? 12 : 6, .85);

/** A hair style over a head of an age. */
export function drawFarHair(m: MeshSink, age: Age, style: FarHair, near = false): void {
  const h = headOf(age, near), sides = near ? 12 : 6;
  switch (style) {
    case "fringe":
      backHair(m, h, .3, hair, near, 1.04);
      for (const side of [-1, 1]) ball(m, h.x - .02, level(h, .55), side * h.rz * .95, .03, .03, .018, hair, 6);
      return;
    case "buzz": cap(m, h, .6, .07, hair, near); return;
    case "headscarf":
      cap(m, h, .5, .12, accent, near);
      shell(m, "y", [[h.x - .03, .79, 0, h.rx * .95, h.rz * 1.15], [h.x - .03, level(h, .2), 0, h.rx * 1.02, h.rz * 1.18],
        [h.x - .025, level(h, .62), 0, h.rx * 1.02, h.rz * 1.16]], accent, sides, .85);
      return;
    case "afro": ball(m, h.x - .06, h.y + .04, 0, h.rx * 1.3, h.ry * 1.28, h.rz * 1.5, hair, near ? 14 : 8); return;
  }
  cap(m, h, style === "bob" || style === "long" || style === "curly" ? .56 : .6, style === "curly" ? .1 : .06, hair, near);
  if (style !== "spiky") backHair(m, h, style === "short" || style === "sidepart" ? .25 : .15, hair, near);
  if (style === "sidepart") shell(m, "x", [[h.x + h.rx * .2, level(h, .98), h.rz * .3, h.rz * .45, .025], [h.x + h.rx * .85, level(h, .84), h.rz * .38, h.rz * .4, .02]], hair, sides, .8);
  if (style === "spiky") for (let i = 0; i < 7; i++) {
    const a = i / 7 * Math.PI * 2, r = i ? .5 : 0;
    shell(m, "y", [[h.x + Math.cos(a) * h.rx * r - .01, level(h, .9), Math.sin(a) * h.rz * r, .025, .025], [h.x + Math.cos(a) * h.rx * r * 1.1 - .015, level(h, 1.18), Math.sin(a) * h.rz * r * 1.1, .003, .003]], hair, 4, 1);
  }
  if (style === "curly") for (let i = 0; i < (near ? 12 : 6); i++) {
    const a = (i / (near ? 12 : 6)) * Math.PI * 1.6 + Math.PI * .7;
    ball(m, h.x + Math.cos(a) * h.rx * .95 - .01, level(h, .78 + (i % 3) * .07), Math.sin(a) * h.rz * 1.02, .034, .032, .034, hair, near ? 7 : 5);
  }
  if (style === "bob" || style === "long") for (const side of [-1, 1]) shell(m, "y", [
    [h.x - .02, style === "long" ? .7 : level(h, .16), side * h.rz * .86, h.rx * .7, h.rz * .3],
    [h.x - .02, level(h, .45), side * h.rz * .9, h.rx * .82, h.rz * .34], [h.x - .02, level(h, .75), side * h.rz * .7, h.rx * .8, h.rz * .4]], hair, sides, .85);
  if (style === "long") shell(m, "y", [[h.x - h.rx * .55, .66, 0, h.rx * .5, h.rz * 1.1], [h.x - h.rx * .5, level(h, .3), 0, h.rx * .65, h.rz * 1.08],
    [h.x - h.rx * .3, level(h, .7), 0, h.rx * .75, h.rz * 1.02]], hair, sides, .85);
  if (style === "ponytail") {
    ball(m, h.x - h.rx * .98, level(h, .66), 0, .018, .02, .02, accent, 6);
    limb(m, [h.x - h.rx * 1.02, level(h, .62), 0, .034], [h.x - h.rx * 1.3, level(h, .62) - .19, 0, .016], hair, sides, .03);
  }
  if (style === "bun") ball(m, h.x - h.rx * .55, level(h, 1.02), 0, .05, .045, .05, hair, near ? 10 : 6);
  if (style === "braids") for (const side of [-1, 1])
    limb(m, [h.x - h.rx * .55, level(h, .4), side * h.rz * .62, .026], [h.x - h.rx * .9, .64, side * h.rz * .75, .018], hair, sides, .026);
  if (style === "locs") for (let i = 0; i < (near ? 11 : 5); i++) {
    const a = Math.PI * (.55 + i / (near ? 10 : 4) * .9), x = h.x + Math.cos(a) * h.rx * .95, z = Math.sin(a) * h.rz * 1.02 * (a > Math.PI ? -1 : 1);
    limb(m, [x, level(h, .7), z, .02], [x - .02, level(h, -.25) + (i % 2) * .03, z * 1.08, .014], hair, near ? 6 : 4);
  }
}

/** A hat over the hair, in the accent colour. */
export function drawFarHat(m: MeshSink, age: Age, hat: Exclude<Hat, "none">, near = false): void {
  const h = headOf(age, near), sides = near ? 14 : 7;
  if (hat === "brim") {
    cap(m, h, .74, .08, accent, near);
    shell(m, "y", [[h.x, level(h, .72), 0, h.rx * 1.9, h.rz * 2], [h.x, level(h, .76), 0, h.rx * 1.85, h.rz * 1.95]], accent, sides, .9);
    if (near) shell(m, "y", [[h.x - .005, level(h, .76), 0, h.rx * 1.1, h.rz * 1.1], [h.x - .005, level(h, .82), 0, h.rx * 1.1, h.rz * 1.1]], trim, sides, .85);
    return;
  }
  cap(m, h, hat === "beanie" ? .55 : .64, hat === "beanie" ? .13 : .11, accent, near, hat === "flatcap" ? -.01 : 0);
  if (hat === "cap" || hat === "flatcap") shell(m, "x", [[h.x + h.rx * .6, level(h, .66), 0, h.rz * 1.05, .008], [h.x + h.rx * (hat === "cap" ? 1.75 : 1.4), level(h, .62), 0, h.rz * .9, .007]], accent, 8, .9);
  if (hat === "beanie" && near) {
    shell(m, "y", [[h.x, level(h, .53), 0, h.rx * 1.16, h.rz * 1.16], [h.x, level(h, .66), 0, h.rx * 1.16, h.rz * 1.16]], accent, sides, .85);
    ball(m, h.x - .01, level(h, 1.17), 0, .03, .028, .03, trim, 8);
  }
}

/** A beard, mustache or goatee in the hair colour. */
export function drawFarBeard(m: MeshSink, age: Age, beard: FarBeard, near = false): void {
  const h = headOf(age, near), x = front(h, 0, .92), y = h.y - .058;
  if (beard !== "goatee") m.box(x - .004, y + .009, 0, .016, .013, beard === "full" ? .05 : .046, hair);
  if (beard === "goatee") m.box(x - .008, y - .045, 0, .026, .036, .032, hair);
  if (beard === "full") shell(m, "y", [[h.x + .012, level(h, -.03), 0, h.rx * .5, h.rz * .55], [h.x + .006, level(h, .1), 0, h.rx * .82, h.rz * .78],
    [h.x, level(h, .26), 0, h.rx * .96, h.rz * 1.02], [h.x - .01, level(h, .48), 0, h.rx * .9, h.rz * 1.03]], hair, near ? 12 : 6, .8);
}

