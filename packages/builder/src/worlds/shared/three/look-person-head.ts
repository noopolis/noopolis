// A person's head in the person frame: its shape, simple face and glasses as separate shared parts, so a crowd of
// different people draws from a few dozen models (hair, hats and beards: look-person-hair*.ts). Brows are the hair
// slot, skin the skin slot and irises the eye slot (look-kit.ts). The face sits on the head's front (+X).
import { ball, hair, shell, skin, trim, type MeshSink, type Section } from "./look-kit.ts";
import type { Age, Brows, Eyes, Glasses, HeadShape, Mouth, Nose } from "./look-person-traits.ts";

export interface Head { x: number; y: number; rx: number; ry: number; rz: number }

const ink = "#1d1714", white = "#f6f3ee", lips = "#8f4a42", mouthLine = "#5e2a26", frame = "#1d2224";
const shapeOf: Readonly<Record<HeadShape, readonly [number, number, number, number]>> = {
  round: [1, .96, 1.06, .9], oval: [1, 1.05, .96, .85], square: [1, 1, 1.03, .62], long: [.98, 1.1, .93, .8],
};
// Rings from chin (0) to crown (1): height, then depth and width against the head's radii.
export const profile: readonly (readonly [number, number, number])[] = [[0, .42, .46], [.1, .7, .66], [.28, .9, .86], [.5, 1, .98],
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

/** The ring of a bare head at height t (0 chin, 1 crown): centre x and y, depth and width radii and the ring's
 * exponent (look-kit.ts shell). Hair, hats and beards lie over these rings, so they fit every shape. */
export function skullRing(h: Head, shape: HeadShape, soft: boolean, t: number): readonly [x: number, y: number, a: number, b: number, exponent: number] {
  const [ax, ay0, az, exponent] = shapeOf[shape], square = shape === "square" && !soft, ay = soft ? ay0 * .97 : ay0;
  const at = Math.min(1, Math.max(0, t)), i = Math.max(1, profile.findIndex(([pt]) => pt >= at)), [t0, dx0, dz0] = profile[i - 1]!, [t1, dx1, dz1] = profile[i]!;
  const k = t1 > t0 ? (at - t0) / (t1 - t0) : 0, jaw = soft ? 1 - .16 * Math.max(0, 1 - at / .5) : 1;
  // A square jaw widens the two lowest rings.
  const chin = square ? (i - 1 < 2 ? 1 - k : 0) + (i < 2 ? k : 0) : 0;
  const dx = dx0 + (dx1 - dx0) * k + chin * .12, dz = dz0 + (dz1 - dz0) * k + chin * .14;
  return [h.x + (.5 - at) * .02, h.y + h.ry - 2 * h.ry * ay * (1 - at), h.rx * ax * dx * (soft ? 1 - (1 - jaw) * .5 : 1), h.rz * az * dz * jaw, exponent];
}

/** The bare head (skin) of a shape, with ears close up and a simple face from afar; `sides` rounds it further. A
 * woman's (`soft`) jaw and chin are narrower and her face a little shorter. */
export function drawHead(m: MeshSink, age: Age, shape: HeadShape, near: boolean, sides = near ? 14 : 7, soft = false): void {
  const h = headOf(age, near), az = shapeOf[shape][2], exponent = shapeOf[shape][3];
  // Every shape shares the crown, so hair and hats fit all of them; a longer or shorter head moves the chin.
  const rings = (near ? profile : plain.map((i) => profile[i]!)).map(([t]): Section => {
    const [x, y, a, b] = skullRing(h, shape, soft, t);
    return [x, y, 0, a, b];
  });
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

/** Glasses or sunglasses over the eyes. */
export function drawGlasses(m: MeshSink, age: Age, kind: Exclude<Glasses, "none">): void {
  const h = headOf(age, true), y = h.y + .004, z = h.rz * .38, x = front(h, z) + .006, w = kind === "round" ? .034 : .04, t = kind === "round" ? .034 : .03;
  for (const side of [-1, 1]) {
    const at = side * z;
    if (kind === "sun") m.box(x, y - t / 2, at, .006, t, w, "#14181c");
    m.box(x, y + t / 2 - .004, at, .008, .006, w + .004, frame);
    m.box(x, y - t / 2, at, .008, .005, w + .004, frame);
    for (const edge of [-1, 1]) m.box(x, y - t / 2, at + edge * w / 2, .008, t, .005, frame);
    const edge = z + w / 2, temple = h.rz * .99;
    m.box(x, y + t / 2 - .006, side * (edge + temple) / 2, .006, .004, temple - edge, frame);
    m.box((h.x + x) * .5, y + t / 2 - .006, side * temple, x - h.x, .004, .004, frame);
  }
  m.box(x + .002, y + .004, 0, .006, .005, z * 2 - w, frame);
}
