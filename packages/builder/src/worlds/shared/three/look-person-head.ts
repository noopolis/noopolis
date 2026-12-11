// A person's head in the person frame: its shape, face, hair, hat, beard and glasses as separate shared parts, so a
// crowd of different people draws from a few dozen models. Hair, brows and beards are the hair slot, skin the skin
// slot, hats and scarves the accent and irises the eye slot (look-kit.ts). The face sits on the head's front (+X).
import { accent, ball, hair, limb, shell, skin, trim, type Material, type MeshSink, type Section } from "./look-kit.ts";
import type { Age, Beard, Brows, Eyes, Glasses, HairStyle, Hat, HeadShape, Mouth, Nose } from "./look-person-traits.ts";

export interface Head { x: number; y: number; rx: number; ry: number; rz: number }

const ink = "#1d1714", white = "#f6f3ee", lips = "#8f4a42", mouthLine = "#5e2a26", frame = "#1d2224";
const shapeOf: Readonly<Record<HeadShape, readonly [number, number, number, number]>> = {
  round: [1, .96, 1.06, .9], oval: [1, 1.05, .96, .85], square: [1, 1, 1.03, .62], long: [.98, 1.1, .93, .8],
};
// Rings from chin (0) to crown (1): height, then depth and width against the head's radii.
const profile: readonly (readonly [number, number, number])[] = [[0, .42, .46], [.1, .7, .66], [.28, .9, .86], [.5, 1, .98],
  [.7, 1, 1], [.86, .9, .9], [.96, .6, .6], [1, .22, .22]];
const plain = [0, 2, 3, 5, 7];

/** The head of an age in the person frame (look-person-traits.ts frameOf: neck at 0.8). Up close (`fine`) it takes an
 * adult's proportions, about a sixth of the body; from afar the larger head reads better. */
export function headOf(age: Age, fine = false): Head {
  const k = age === "child" ? 1.14 : 1;
  return fine ? { x: .012, y: .8 + .088 * k + .03, rx: .083 * k, ry: .088 * k, rz: .074 * k }
    : { x: .012, y: .8 + .1 * k + .035, rx: .09 * k, ry: .1 * k, rz: .082 * k };
}

export const level = (h: Head, t: number): number => h.y - h.ry + 2 * h.ry * t;
export const front = (h: Head, z: number, at = 1): number => h.x + h.rx * at * Math.sqrt(Math.max(0, 1 - (z / (h.rz * at)) ** 2)) * .97;

/** The bare head (skin) of a shape, with ears close up and a simple face from afar; `sides` rounds it further. A
 * woman's (`soft`) jaw and chin are narrower and her face a little shorter. */
export function drawHead(m: MeshSink, age: Age, shape: HeadShape, near: boolean, sides = near ? 14 : 7, soft = false): void {
  const h = headOf(age, near), [ax, ay0, az, exponent] = shapeOf[shape], square = shape === "square" && !soft, ay = soft ? ay0 * .97 : ay0;
  const jaw = (t: number): number => soft ? 1 - .16 * Math.max(0, 1 - t / .5) : 1;
  const rings = (near ? profile : plain.map((i) => profile[i]!)).map(([t, dx, dz], i): Section =>
    // Every shape shares the crown, so hair and hats fit all of them; a longer or shorter head moves the chin.
    [h.x + (.5 - t) * .02, h.y + h.ry - 2 * h.ry * ay * (1 - t), 0,
      h.rx * ax * (square && i < 2 ? dx + .12 : dx) * (soft ? 1 - (1 - jaw(t)) * .5 : 1), h.rz * az * (square && i < 2 ? dz + .14 : dz) * jaw(t)]);
  shell(m, "y", rings, skin, sides, exponent);
  if (near) for (const side of [-1, 1]) ball(m, h.x - .012, h.y - .006, side * h.rz * az * .98, .016, .026, .014, skin, sides > 14 ? 10 : 6);
  if (near) return;
  const eye = h.y + .004, z = h.rz * .38;
  for (const side of [-1, 1]) m.box(front(h, z) - .004, eye - .012, side * z, .012, .024, .02, ink);
  m.box(front(h, 0, .9) - .006, h.y - .055, 0, .012, .01, .038, mouthLine);
}

function eyes(m: MeshSink, h: Head, kind: Eyes): void {
  const y = h.y + .004, z = h.rz * .38;
  for (const side of [-1, 1]) {
    const x = front(h, z), at = side * z;
    if (kind === "dot") { m.box(x - .004, y - .012, at, .012, .024, .016, ink); continue; }
    if (kind === "narrow") { m.box(x - .003, y - .004, at, .01, .008, .032, ink); continue; }
    const [w, t, iris] = kind === "wide" ? [.032, .03, .02] : kind === "round" ? [.026, .026, .016] : [.034, .018, .016];
    m.box(x - .004, y - t / 2, at, .01, t, w, white);
    m.box(x + .002, y - iris / 2, at + side * .002, .006, iris, iris, trim);
    m.box(x + .004, y - iris * .25, at + side * .002, .004, iris * .5, iris * .5, ink);
    m.box(x + .006, y + iris * .15, at - side * .003, .003, .005, .005, white);
    m.box(x - .002, y + t / 2 - .002, at, .01, .005, w + .004, ink);
  }
}

function brows(m: MeshSink, h: Head, kind: Brows): void {
  const y = h.y + .036, z = h.rz * .4;
  for (const side of [-1, 1]) {
    const x = front(h, z) - .002;
    if (kind === "arched") {
      m.box(x, y, side * (z - .01), .01, .01, .022, hair);
      m.box(x - .002, y + .006, side * (z + .01), .01, .01, .02, hair);
      continue;
    }
    const [w, t] = kind === "thick" ? [.042, .016] : kind === "thin" ? [.034, .007] : [.04, .011];
    m.box(x, y, side * z, .01, t, w, hair);
  }
}

function nose(m: MeshSink, h: Head, kind: Nose): void {
  const x = front(h, 0), y = h.y - .022;
  if (kind === "button") ball(m, x + .004, y, 0, .016, .016, .017, skin, 8);
  else if (kind === "small") ball(m, x + .002, y + .002, 0, .011, .012, .012, skin, 6);
  else if (kind === "broad") {
    ball(m, x + .004, y - .002, 0, .016, .017, .028, skin, 8);
    for (const side of [-1, 1]) m.box(x + .008, y - .018, side * .012, .01, .006, .008, mouthLine);
  } else shell(m, "y", [[x - .004, y - .02, 0, .02, kind === "long" ? .014 : .012], [x + (kind === "long" ? .016 : .01), y - .012, 0, .018, .013],
    [x + .002, y + (kind === "long" ? .04 : .03), 0, .008, .008]], skin, 6, .8);
}

function mouth(m: MeshSink, h: Head, kind: Mouth): void {
  const x = front(h, 0, .92) - .004, y = h.y - .058;
  if (kind === "smile") {
    m.box(x, y - .003, 0, .01, .007, .022, mouthLine);
    for (const side of [-1, 1]) m.box(x - .002, y + .002, side * .016, .01, .007, .012, mouthLine);
  } else if (kind === "grin") {
    m.box(x - .001, y - .006, 0, .01, .016, .04, mouthLine);
    m.box(x + .002, y - .002, 0, .008, .008, .032, white);
  } else if (kind === "full") {
    m.box(x - .002, y - .008, 0, .012, .018, .042, lips);
    m.box(x + .002, y - .001, 0, .01, .004, .04, mouthLine);
  } else m.box(x, y - .003, 0, .01, kind === "small" ? .009 : .007, kind === "small" ? .02 : .036, mouthLine);
}

/** The close-up face: eyes, brows, nose and mouth. */
export function drawFace(m: MeshSink, age: Age, kind: { eyes: Eyes; brows: Brows; nose: Nose; mouth: Mouth }): void {
  const h = headOf(age, true);
  eyes(m, h, kind.eyes);
  brows(m, h, kind.brows);
  nose(m, h, kind.nose);
  mouth(m, h, kind.mouth);
}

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
export function drawHair(m: MeshSink, age: Age, style: HairStyle, near: boolean): void {
  const h = headOf(age, near), sides = near ? 12 : 6;
  switch (style) {
    case "bald": return;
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
export function drawHat(m: MeshSink, age: Age, hat: Exclude<Hat, "none">, near: boolean): void {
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
export function drawBeard(m: MeshSink, age: Age, beard: Exclude<Beard, "none">, near: boolean): void {
  const h = headOf(age, near), x = front(h, 0, .92), y = h.y - .058;
  if (beard !== "goatee") m.box(x - .004, y + .009, 0, .016, .013, beard === "full" ? .05 : .046, hair);
  if (beard === "goatee") m.box(x - .008, y - .045, 0, .026, .036, .032, hair);
  if (beard === "full") shell(m, "y", [[h.x + .012, level(h, -.03), 0, h.rx * .5, h.rz * .55], [h.x + .006, level(h, .1), 0, h.rx * .82, h.rz * .78],
    [h.x, level(h, .26), 0, h.rx * .96, h.rz * 1.02], [h.x - .01, level(h, .48), 0, h.rx * .9, h.rz * 1.03]], hair, near ? 12 : 6, .8);
}

/** Glasses or sunglasses over the eyes. */
export function drawGlasses(m: MeshSink, age: Age, kind: Exclude<Glasses, "none">): void {
  const h = headOf(age, true), y = h.y + .004, z = h.rz * .38, x = front(h, z) + .006, w = kind === "round" ? .034 : .04, t = kind === "round" ? .034 : .03;
  for (const side of [-1, 1]) {
    const at = side * z;
    if (kind === "sun") m.box(x, y - t / 2, at, .006, t, w, "#14181c");
    m.box(x, y + t / 2 - .004, at, .008, .006, w + .004, frame);
    m.box(x, y - t / 2, at, .008, .005, w + .004, frame);
    for (const edge of [-1, 1]) m.box(x, y - t / 2, at + edge * w / 2, .008, t, .005, frame);
    m.box(h.x, y + t / 2 - .006, side * h.rz * .99, h.rx * 1.6, .005, .005, frame);
  }
  m.box(x + .002, y + .004, 0, .006, .005, z * 2 - w, frame);
}
