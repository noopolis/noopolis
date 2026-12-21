// A person's body below the neck in the person frame (look-person-traits.ts): legs, shoes, hips, torso and arms as
// rounded lofts, dressed in one of the garments, standing, seated or asleep. Colours are palette slots (skin, lower
// clothes, accent, sleeves, shins, shoes) and the shirt is the instance paint, so one body serves every colourway.
// Close up it gains more sides and sections, soles, a belt, collars, buttons and pockets.
import { accent, ball, hair, limb, lower, shell, shin, shoes, skin, sleeve, tinted, type Material, type MeshSink, type Section } from "./look-kit.ts";
import type { Frame, Garment } from "./look-person-traits.ts";
import { robotPillowHeight } from "../layout/index.ts";

const belt = "#3a2c22", collar = "#f1eee8", button = "#2a2522", sole = "#d8d2c8";

// The garment's paints: the torso and upper arms, and whether it has a skirt (and in what).
function dress(garment: Garment): { top: Material; skirt: Material | null; tail: Material | null } {
  if (garment === "jacket") return { top: accent, skirt: null, tail: null };
  if (garment === "coat") return { top: accent, skirt: null, tail: accent };
  if (garment === "dress") return { top: tinted, skirt: tinted, tail: null };
  if (garment === "skirt") return { top: tinted, skirt: lower, tail: null };
  return { top: tinted, skirt: null, tail: null };
}

function shoe(m: MeshSink, f: Frame, x: number, z: number, near: boolean): void {
  const r = f.legR;
  if (!near) { m.box(x + .02, 0, z, .14, .065, r * 2.05, shoes); return; }
  shell(m, "x", [
    [x - .05, .034, z, r * .78, .026], [x - .04, .038, z, r * 1.02, .036], [x + .03, .034, z, r * 1.05, .032],
    [x + .085, .029, z, r * .9, .024], [x + .1, .024, z, r * .5, .014],
  ], shoes, 10, .8);
  m.box(x + .025, 0, z, .155, .012, r * 2.1, sole);
}

// Skirts, dresses and coat tails flare from the waist, inside the arms so the walk keeps them on the body.
function flare(m: MeshSink, f: Frame, paint: Material, hem: number, near: boolean): void {
  const out = (w: number): number => Math.min(w, f.tune - .012);
  const rings: Section[] = [[.005, hem, 0, f.depth + .05, out(f.hip + .06)], [0, .4, 0, f.depth + .03, out(f.hip + .03)],
    [0, .5, 0, f.depth + .012, out(f.waist + .012)]];
  shell(m, "y", rings, paint, near ? 12 : 6, .85);
}

function torso(m: MeshSink, f: Frame, garment: Garment, seated: boolean, near: boolean): void {
  const { top, skirt, tail } = dress(garment), sides = near ? 14 : 6, open = garment === "jacket" || garment === "coat";
  const grow = open ? .01 : 0, front = f.depth * 1.08 + f.belly * .4 + grow;
  shell(m, "y", [[0, .385, 0, f.depth * .9, f.hip * .94], [0, .475, 0, f.depth, f.hip]], skirt ?? lower, sides, .8);
  shell(m, "y", (near ? [
    [0, .455, 0, f.depth + .004 + grow, f.waist + grow], [f.belly * .4, .53, 0, f.depth + f.belly * .8 + grow, f.waist * 1.01 + f.belly * .3 + grow],
    [f.belly * .4, .6, 0, f.depth + f.belly + grow, f.waist * 1.03 + f.belly * .3 + grow], [.006, .67, 0, front, f.chest + grow],
    [-.004, .735, 0, f.depth * 1.02 + grow, f.shoulder + grow * .5], [-.008, .775, 0, f.depth * .82, f.shoulder * .82],
    [-.008, .8, 0, f.depth * .5, f.shoulder * .48],
  ] : [
    [0, .455, 0, f.depth + grow, f.waist + grow], [f.belly * .4, .57, 0, f.depth + f.belly + grow, f.waist + f.belly * .3 + grow],
    [.006, .68, 0, front, f.chest + grow], [-.006, .765, 0, f.depth * .92, f.shoulder], [-.008, .8, 0, f.depth * .5, f.shoulder * .5],
  ]) as Section[], top, sides, .78);
  // Seated, the skirt or coat tail lies over the thighs instead (seatedLegs).
  if (skirt && !seated) flare(m, f, skirt, garment === "dress" ? .26 : .3, near);
  if (tail && !seated) flare(m, f, tail, .22, near);
  if (open) m.box(front - .004, .5, 0, .016, .27, garment === "coat" ? .05 : .07, tinted);
  if (garment === "hoodie") shell(m, "y", [
    [-f.depth * .8, .73, 0, .05, f.shoulder * .55], [-f.depth * .95, .8, 0, .06, f.shoulder * .6], [-f.depth * .85, .85, 0, .045, f.shoulder * .45],
  ], tinted, sides, .8);
  if (!near) return;
  if (!skirt && !tail) shell(m, "y", [[0, .462, 0, f.depth + .007 + grow, f.waist + .007 + grow], [0, .485, 0, f.depth + .008 + grow, f.waist + .008 + grow]], belt, sides, .78);
  if (garment === "fitted" || garment === "jacket") for (const side of [-1, 1])
    m.box(f.depth * .55, .77, side * .03, .05, .03, .04, garment === "jacket" ? tinted : collar, side * .5);
  if (garment === "coat") for (let i = 0; i < 3; i++) m.box(front + .004, .52 + i * .08, .03, .008, .018, .018, button);
  if (garment === "hoodie") {
    m.box(front - .006, .5, 0, .014, .08, f.chest * .9, tinted);
    for (const side of [-1, 1]) m.box(front - .002, .69, side * .025, .008, .07, .008, collar);
  }
}

function standingLegs(m: MeshSink, f: Frame, garment: Garment, near: boolean): void {
  const r = f.legR, thighs = garment === "dress" || garment === "skirt" ? shin : lower, sides = near ? 10 : 6;
  for (const side of [-1, 1]) {
    const z = side * f.legZ;
    shoe(m, f, 0, z, near);
    shell(m, "y", near ? [[0, .06, z, r * .8, r * .8], [.006, .16, z, r * .95, r * .92], [.002, .25, z, r * .96, r * .94], [0, .275, z, r, r]]
      : [[0, .06, z, r * .82, r * .82], [0, .27, z, r, r]], shin, sides, .85);
    shell(m, "y", near ? [[0, .265, z, r * 1.01, r], [0, .36, z, r * 1.14, r * 1.1], [-.004, .45, z, r * 1.22, r * 1.18]]
      : [[0, .265, z, r * 1.02, r], [-.004, .45, z, r * 1.2, r * 1.16]], thighs, sides, .85);
  }
}

function seatedLegs(m: MeshSink, f: Frame, garment: Garment, near: boolean): void {
  const r = f.legR, thighs = garment === "dress" || garment === "skirt" ? shin : lower, sides = near ? 10 : 6;
  for (const side of [-1, 1]) {
    const z = side * f.legZ;
    limb(m, [-.01, .42, z, r * 1.2], [.25, .41, z, r], thighs, sides);
    limb(m, [.255, .43, z, r * .95], [.26, .065, z, r * .8], shin, sides);
    shoe(m, f, .25, z, near);
  }
  const skirt = dress(garment).skirt ?? dress(garment).tail;
  if (skirt) shell(m, "x", [[-.04, .43, 0, Math.min(f.hip + .03, f.tune - .012), .05], [.27, .42, 0, Math.min(f.hip + .045, f.tune - .012), .045]], skirt, sides, .85);
}

function arms(m: MeshSink, f: Frame, garment: Garment, seated: boolean, near: boolean, free: boolean): void {
  const r = f.armR, top = dress(garment).top, sides = near ? 10 : 6;
  for (const side of [-1, 1]) {
    const z = side * f.armZ;
    ball(m, -.006, .745, z, r * 1.12, r * 1.05, r * 1.1, top, sides);
    // A right arm that holds something (a tray, look-person-tray.ts) is drawn with what it holds.
    if (free && side > 0 && !seated) continue;
    if (seated) {
      limb(m, [-.006, .76, z, r], [.02, .58, z, r * .9], top, sides);
      limb(m, [.01, .57, z, r * .88], [.2, .47, z, r * .72], sleeve, sides);
      ball(m, .23, .465, z, r * .85, r * .75, r * .78, skin, sides);
      continue;
    }
    shell(m, "y", near ? [[-.006, .765, z, r, r], [-.002, .67, z, r * .96, r * .95], [.004, .6, z, r * .9, r * .9]]
      : [[-.006, .765, z, r, r], [.004, .6, z, r * .9, r * .9]], top, sides, .85);
    shell(m, "y", near ? [[.004, .61, z, r * .9, r * .9], [.012, .52, z, r * .82, r * .8], [.02, .455, z, r * .72, r * .7]]
      : [[.004, .61, z, r * .88, r * .88], [.02, .455, z, r * .72, r * .7]], sleeve, sides, .85);
    ball(m, .024, .41, z, r * .78, r * 1.05, r * .74, skin, sides);
    if (near) ball(m, .045, .43, z - side * r * .35, r * .3, r * .45, r * .28, skin, 6);
  }
}

/** A person's body below the neck, standing or seated, at one level of detail; with `free` the right arm is left to
 * what it holds. */
export function drawBody(m: MeshSink, f: Frame, garment: Garment, seated: boolean, near: boolean, free = false): void {
  if (seated) seatedLegs(m, f, garment, near);
  else standingLegs(m, f, garment, near);
  torso(m, f, garment, seated, near);
  arms(m, f, garment, seated, near, free);
  limb(m, [-.006, .79, 0, f.legR * .78], [-.002, f.headY - f.headR[1] * .5, 0, f.legR * .72], skin, near ? 10 : 6);
}

/**
 * A person asleep under a blanket, head toward +X, in the robot's bed frame (robot-measures.ts): the blanket on the
 * mattress at y = 0, its hem folded onto the pillow and the head resting on the pillow top. One plain model.
 */
export function drawSleeper(m: MeshSink, f: Frame, near: boolean): void {
  const [rx, ry, rz] = f.headR, pillow = robotPillowHeight, sides = near ? 12 : 6;
  shell(m, "x", [[-.62, .07, 0, .2, .07], [-.5, .1, 0, f.shoulder + .06, .1], [.02, .12, 0, f.shoulder + .07, .12],
    [.13, pillow + .07, 0, f.shoulder + .04, .07], [.2, pillow + .055, 0, f.shoulder - .01, .055]], tinted, sides, .7);
  if (near) shell(m, "x", [[.17, pillow + .06, 0, f.shoulder + .01, .06], [.215, pillow + .065, 0, f.shoulder - .005, .06]], collar, sides, .7);
  const headY = pillow + rx * .95;
  ball(m, .34, headY, 0, ry, rx * .95, rz, skin, near ? 10 : 6);
  shell(m, "x", [[.28, headY + .004, 0, rz * 1.06, rx * .96], [.38, headY + .008, 0, rz * 1.08, rx * .98], [.44, headY + .008, 0, rz * .8, rx * .7]],
    hair, near ? 10 : 6, .8);
}
