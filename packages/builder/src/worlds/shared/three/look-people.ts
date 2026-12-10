// People: tiny humans with simple faces, of every age, build, skin tone and dress. Standing in the biped frame
// (hips at 0.44, legs at |z| < 0.1, arms at |z| >= 0.15), seated with the pelvis on the seat (0.366) and feet on the
// floor, or lying on a bed with the head toward +X. The shirt takes the instance paint; the rest is the person's own.
import { ball, idHash, tinted, type MeshSink } from "./look-kit.ts";

export type PersonPose = "standing" | "seated" | "sleeping";

export interface PersonTraits {
  skin: string;
  hair: string;
  style: "short" | "long" | "bun" | "cap" | "bald" | "curly";
  bottom: "trousers" | "skirt" | "shorts";
  legs: string;
  shoes: string;
  broad: boolean;
  age: "child" | "adult" | "elder";
  sleeve: "long" | "short";
  extra: "none" | "bag" | "scarf" | "glasses";
}

const skins = ["#f3d2b8", "#e6b48f", "#c98e64", "#a56a43", "#7a4a2c", "#53321f"] as const;
const hairs = ["#2a1f1a", "#4a3020", "#7a5230", "#c99a52", "#9b4a26", "#1b1b1f"] as const;
const greys = ["#d9d6d0", "#b9b6b0", "#efece6"] as const;
const legColors = ["#2f3b55", "#3a3a3e", "#6b5a45", "#46607e", "#8a7a5a", "#5a3a3a"] as const;
const shoeColors = ["#2a2522", "#f1eee8", "#6b4a2e", "#3c4a5c"] as const;
const styles = ["short", "long", "bun", "cap", "curly", "short", "long"] as const;
const extras = ["none", "none", "bag", "scarf", "glasses", "none"] as const;

// Twenty-four adults and six children, so a crowd shows many people and still draws in a few dozen batches.
export const personVariants = 30;

/** The traits of one of the person variants. */
export function personTraits(variant: number): PersonTraits {
  const child = variant >= 24, i = child ? variant - 24 : variant;
  const elder = !child && i % 6 === 5;
  const style = elder ? (i % 4 === 1 ? "bald" : "short") : styles[(i * 5 + 1) % styles.length]!;
  return {
    skin: skins[(i * 7 + (child ? 3 : 0)) % skins.length]!,
    hair: elder ? greys[i % greys.length]! : hairs[(i * 3 + 2) % hairs.length]!,
    style,
    bottom: (["trousers", "skirt", "trousers", "shorts"] as const)[(i * 3) % 4]!,
    legs: legColors[(i * 5) % legColors.length]!,
    shoes: shoeColors[(i * 7) % shoeColors.length]!,
    broad: i % 4 === 3,
    age: child ? "child" : elder ? "elder" : "adult",
    sleeve: i % 3 === 1 ? "short" : "long",
    extra: child ? (i % 2 ? "bag" : "none") : extras[(i * 5) % extras.length]!,
  };
}

/** Which variant a person wears: children from the children's set, everyone else from the adults'. */
export const personVariant = (id: string, child: boolean): number => child ? 24 + idHash(id, 11) % 6 : idHash(id, 7) % 24;

function face(m: MeshSink, t: PersonTraits, x: number, y: number, near: boolean): void {
  const eye = "#2a2320";
  for (const side of [-1, 1]) m.box(x, y + .085, side * .05, .012, near ? .032 : .04, near ? .026 : .032, eye);
  m.box(x, y + .035, 0, .012, .014, near ? .05 : .06, "#9a4a42");
  if (!near) return;
  for (const side of [-1, 1]) {
    m.box(x - .003, y + .125, side * .05, .012, .01, .045, t.age === "elder" ? "#d9d6d0" : t.hair);
    m.box(x - .006, y + .055, side * .075, .01, .022, .028, "#e7a08e");
    m.box(x - .1, y + .06, side * .113, .05, .06, .012, t.skin);
  }
  m.box(x + .012, y + .06, 0, .02, .03, .03, t.skin);
  if (t.extra === "glasses") for (const side of [-1, 1]) m.box(x + .004, y + .078, side * .05, .01, .045, .05, "#1d2224");
}

function head(m: MeshSink, t: PersonTraits, x: number, y: number, near: boolean): void {
  const size = t.age === "child" ? .27 : .24, half = size / 2;
  if (near) ball(m, x, y + half, 0, half, half * 1.02, half * .94, t.skin, 10);
  else m.box(x, y, 0, size, size, size * .92, t.skin);
  face(m, t, x + half - .002, y + (t.age === "child" ? .02 : 0), near);
  const top = y + size, back = x - half;
  if (t.style === "bald") { m.box(back + .02, y + .08, 0, .05, .08, size * .95, t.hair); return; }
  if (t.style === "cap") {
    m.box(x - .01, top - .04, 0, size + .03, .08, size + .02, "#c9453f");
    m.box(x + half + .04, top - .04, 0, .1, .02, size * .8, "#c9453f");
    return;
  }
  const crown = t.style === "curly" ? .1 : .07;
  m.box(x - .01, top - .03, 0, size + .02, crown, size + .02, t.hair);
  m.box(back + .01, y + .05, 0, .05, size - .02, size + .02, t.hair);
  for (const side of [-1, 1]) m.box(x - .04, y + .1, side * (half + .005), size * .6, size * .55, .02, t.hair);
  if (t.style === "long") m.box(back + .02, y - .2, 0, .06, .3, size * .9, t.hair);
  if (t.style === "bun") m.box(back - .02, top - .02, 0, .1, .09, .1, t.hair);
  if (t.style === "curly" && near) for (const side of [-1, 1]) ball(m, x - .02, top, side * .07, .06, .05, .06, t.hair, 6);
}

function arms(m: MeshSink, t: PersonTraits, near: boolean): void {
  const z = t.broad ? .2 : .185;
  for (const side of [-1, 1]) {
    if (t.sleeve === "short") {
      m.box(0, .64, side * z, .085, .14, .065, tinted);
      m.box(0, .46, side * z, .07, .18, .056, t.skin);
    } else m.box(0, .46, side * z, .085, .32, .065, tinted);
    m.box(near ? .005 : 0, .4, side * z, .07, .07, .055, t.skin);
  }
}

function standing(m: MeshSink, t: PersonTraits, near: boolean): void {
  const torsoW = t.broad ? .28 : .24, chest = t.age === "child" ? .3 : .34;
  for (const side of [-1, 1]) {
    m.box(.03, 0, side * .065, .16, .05, .085, t.shoes);
    const leg = t.bottom === "trousers" ? t.legs : t.skin;
    m.box(0, .04, side * .065, .1, t.bottom === "shorts" ? .24 : .42, .09, leg);
    if (t.bottom === "shorts") m.box(0, .28, side * .065, .11, .18, .1, t.legs);
  }
  if (t.bottom === "skirt") m.box(0, .22, 0, .2, .26, .2, t.legs);
  m.box(0, .44, 0, .17, chest, torsoW, tinted);
  if (t.bottom !== "skirt") m.box(0, .43, 0, .175, .04, torsoW + .005, near ? "#3a2c22" : t.legs);
  arms(m, t, near);
  const neck = .44 + chest;
  m.box(0, neck, 0, .07, .04, .07, t.skin);
  if (t.extra === "scarf") m.box(.01, neck - .02, 0, .2, .07, .21, "#b8475f");
  if (t.extra === "bag") m.box(-.14, .5, 0, .1, .22, .2, t.age === "child" ? "#e0b13a" : "#5b3f2c");
  if (near) for (const side of [-1, 1]) m.box(.088, neck - .06, side * .04, .005, .05, .03, "#e9e5dc");
  head(m, t, t.age === "elder" ? .02 : 0, neck + .02, near);
}

function seated(m: MeshSink, t: PersonTraits, near: boolean): void {
  const seat = .366, torsoW = t.broad ? .28 : .24, z = t.broad ? .2 : .185;
  for (const side of [-1, 1]) {
    m.box(.1, seat, side * .065, .3, .1, .1, t.bottom === "trousers" ? t.legs : t.skin);
    m.box(.24, .04, side * .065, .09, seat, .09, t.bottom === "trousers" ? t.legs : t.skin);
    m.box(.27, 0, side * .065, .16, .05, .085, t.shoes);
    m.box(.08, .5, side * z, .2, .07, .065, tinted);
    m.box(.2, .5, side * z, .06, .06, .055, t.skin);
  }
  if (t.bottom === "skirt") m.box(.05, seat, 0, .3, .12, .22, t.legs);
  m.box(-.03, seat + .02, 0, .17, .32, torsoW, tinted);
  m.box(-.03, seat + .34, 0, .07, .04, .07, t.skin);
  head(m, t, -.03, seat + .36, near);
}

function sleeping(m: MeshSink, t: PersonTraits, near: boolean): void {
  m.box(-.2, 0, 0, .86, .15, .36, tinted);
  m.box(.25, .14, 0, .12, .03, .36, "#efe9dc");
  const size = t.age === "child" ? .25 : .22;
  m.box(.38, .02, 0, size, size * .9, size * .95, t.skin);
  m.box(.38 - size / 2 + .02, .02, 0, .05, size, size, t.hair);
  if (near) for (const side of [-1, 1]) m.box(.38, .02 + size * .9, side * .05, .03, .005, .03, "#2a2320");
}

/** Draws one person variant in a pose at one level of detail. */
export function drawPerson(m: MeshSink, variant: number, pose: PersonPose, near: boolean): void {
  const t = personTraits(variant);
  if (pose === "seated") seated(m, t, near);
  else if (pose === "sleeping") sleeping(m, t, near);
  else standing(m, t, near);
}
