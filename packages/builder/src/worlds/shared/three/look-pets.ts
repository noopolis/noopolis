// Dogs and cats in the trot frame (legs below 0.3, body over x in [-0.42, 0.42], head ahead, tail behind), as rounded
// lofts in breed proportions. The coat is the instance paint; markings (a saddle, a white chest, spots, patches,
// stripes, siamese points) are palette slots 1 and 2, the eyes slot 3 and a collar slot 4, so each breed's few
// shared models wear every coat its breed comes in. Resting lies down with the paws ahead; asleep, the head drops onto
// the paws and the tail curls along the side.
import { ball, limb, paletteOf, pickOf, shell, slot, tinted, type Material, type MeshSink, type Palette, type Section } from "./look-kit.ts";
import type { Coat } from "./body-glb-pets.ts";

const [mark, second, eyes, collar] = slot as [string, string, string, string];
const nose = "#1d1a18", pupil = "#121010", whisker = "#e9e5dc";

type Ears = "up" | "tall" | "bat" | "flop" | "long" | "fold";
type Tail = "otter" | "bushy" | "curl" | "up" | "stub" | "thin" | "pompon";
type Marking = "none" | "saddle" | "chest" | "points" | "spots" | "patches" | "stripes" | "tricolor" | "mask";
interface Pet {
  legH: number; bodyR: number; bodyW: number; headR: number; snout: number; ears: Ears; tail: Tail; marking: Marking;
  fluff?: "poodle" | "long"; muzzle?: Material;
}

export type DogBreed = "retriever" | "shepherd" | "husky" | "poodle" | "dachshund" | "corgi" | "beagle" | "frenchie" | "terrier" | "dalmatian" | "spaniel";
export const dogBreeds: readonly DogBreed[] = ["retriever", "shepherd", "husky", "poodle", "dachshund", "corgi", "beagle", "frenchie", "terrier",
  "dalmatian", "spaniel", "retriever", "shepherd"];
const dogs: Readonly<Record<DogBreed, Pet>> = {
  retriever: { legH: .35, bodyR: .14, bodyW: .13, headR: .12, snout: .13, ears: "flop", tail: "otter", marking: "none" },
  shepherd: { legH: .32, bodyR: .14, bodyW: .12, headR: .11, snout: .15, ears: "tall", tail: "bushy", marking: "saddle", muzzle: mark },
  husky: { legH: .3, bodyR: .14, bodyW: .13, headR: .115, snout: .12, ears: "up", tail: "curl", marking: "chest", muzzle: mark },
  poodle: { legH: .36, bodyR: .12, bodyW: .1, headR: .1, snout: .12, ears: "flop", tail: "pompon", marking: "none", fluff: "poodle" },
  dachshund: { legH: .14, bodyR: .1, bodyW: .09, headR: .095, snout: .14, ears: "long", tail: "thin", marking: "none" },
  corgi: { legH: .14, bodyR: .13, bodyW: .12, headR: .11, snout: .1, ears: "bat", tail: "stub", marking: "chest" },
  beagle: { legH: .26, bodyR: .12, bodyW: .11, headR: .11, snout: .1, ears: "long", tail: "up", marking: "tricolor", muzzle: tinted },
  frenchie: { legH: .2, bodyR: .14, bodyW: .14, headR: .13, snout: .035, ears: "bat", tail: "stub", marking: "mask", muzzle: mark },
  terrier: { legH: .24, bodyR: .11, bodyW: .1, headR: .1, snout: .09, ears: "fold", tail: "up", marking: "patches" },
  dalmatian: { legH: .34, bodyR: .13, bodyW: .11, headR: .105, snout: .13, ears: "flop", tail: "thin", marking: "spots" },
  spaniel: { legH: .26, bodyR: .13, bodyW: .12, headR: .11, snout: .1, ears: "long", tail: "stub", marking: "patches" },
};
// Each authored animal's size against the robot and how tall its legs stand in the trot frame, as its model file
// gives them (blender/quadrupeds.py fits each from real measures; body-models.test.ts holds the two together).
export const authoredSizes = {
  cat: [.3845, .207], retriever: [.5959, .3484], shepherd: [.6728, .3394], husky: [.5767, .36], poodle: [.5286, .432], dachshund: [.4421, .133],
  corgi: [.4806, .1728], beagle: [.4037, .3257], frenchie: [.3172, .3273], terrier: [.3172, .3491], dalmatian: [.5959, .3716], spaniel: [.4037, .3257],
  horse: [1.5379, .3825],
} as const satisfies Record<string, readonly [scale: number, legs: number]>;

/** How tall a breed's legs stand in the trot frame, for its walk and idle signals (body-gait.ts, body-idle-pose.ts). */
export const dogLegs = (breed: DogBreed): number => authoredSizes[breed][1];
export const dogScale = (breed: DogBreed): number => authoredSizes[breed][0];
/** How a breed's coat is marked on its authored model (body-glb-pets.ts). */
export const dogMarking = (breed: DogBreed): Coat => ({ marking: dogs[breed].marking, earIn: "#c98f86" });
// Coat, markings and second markings each breed comes in.
const white = "#f1ece2", black = "#232020", tan = "#b5783e";
const dogCoats: Readonly<Record<DogBreed, readonly (readonly [string, string, string?])[]>> = {
  retriever: [["#c8964f", "#c8964f"], ["#e3c48f", "#e3c48f"], [black, black], ["#5a3a26", "#5a3a26"], ["#d9b47a", "#d9b47a"]],
  shepherd: [["#b5783e", "#231e1c"], ["#c48a4a", "#2a2320"], [black, "#2a2523"]],
  husky: [["#7d8088", white], ["#2e2e33", white], ["#9a5a32", white], ["#b8b4ae", white]],
  poodle: [[white, white], ["#1f1d1d", "#1f1d1d"], ["#d9a46a", "#d9a46a"], ["#9a9a9a", "#9a9a9a"], ["#6b4a35", "#6b4a35"]],
  dachshund: [["#9a4a26", "#9a4a26"], [black, tan], ["#5a3424", "#5a3424"]],
  corgi: [["#c8742f", white], ["#a8642e", white], [black, white]],
  beagle: [[white, "#b5743a", "#262220"], [white, "#c4874a", "#2e2826"]],
  frenchie: [["#c9a06a", "#262220"], ["#4a3a2e", "#262220"], ["#e8d6b6", "#3a302a"], [white, "#262220"]],
  terrier: [[white, "#b5743a"], [white, black], ["#c9a46a", "#8a5a32"]],
  dalmatian: [[white, "#1d1b1b"], [white, "#6b3a26"]],
  spaniel: [[white, "#6b3a26"], [white, black], [white, "#c4743a"], ["#6b3a26", "#6b3a26"]],
};
const collars = ["#c9453f", "#3f6fb0", "#3e8f62", "#e0b13a", "#8a5aa8", "#e07a3e"] as const;

export type CatCoat = "solid" | "tabby" | "tuxedo" | "siamese" | "calico" | "longhair";
export const catCoats: readonly CatCoat[] = ["solid", "tabby", "tabby", "tuxedo", "siamese", "calico", "longhair", "solid"];
export const catLegs = authoredSizes.cat[1];
// A long coat draws a little fuller.
export const catScale = (coat: CatCoat): number => authoredSizes.cat[0] * (coat === "longhair" ? 1.06 : 1);
export const horseScale = authoredSizes.horse[0], horseLegs = authoredSizes.horse[1];
const cat: Pet = { legH: catLegs, bodyR: .1, bodyW: .09, headR: .11, snout: .035, ears: "up", tail: "up", marking: "none" };
const catLooks: Readonly<Record<CatCoat, Partial<Pet>>> = {
  solid: {}, tabby: { marking: "stripes" }, tuxedo: { marking: "chest", muzzle: mark }, siamese: { marking: "points", muzzle: mark },
  calico: { marking: "patches" }, longhair: { fluff: "long", tail: "bushy", bodyR: .12, bodyW: .115 },
};
const catColors: Readonly<Record<CatCoat, readonly (readonly [string, string, string?])[]>> = {
  solid: [["#26231f", "#26231f"], ["#d9893f", "#d9893f"], ["#8e8e8a", "#8e8e8a"], ["#f1ece2", "#f1ece2"], ["#6d5a48", "#6d5a48"]],
  tabby: [["#d9893f", "#9a5a26"], ["#9a9590", "#4a4642"], ["#a88a62", "#5a4632"]],
  tuxedo: [["#232020", white], ["#5a5a5e", white]],
  siamese: [["#efe3cc", "#4a3a30"], ["#f1ece2", "#6a6a78"]],
  calico: [[white, "#d9893f", "#26231f"]],
  longhair: [["#8e8e8a", "#8e8e8a"], ["#d9893f", "#d9893f"], ["#26231f", "#26231f"], ["#e8dcc6", "#e8dcc6"]],
};
const catEyes = ["#8fb14a", "#d9b23a", "#5a9ac8", "#c98a3a"] as const;
/** How a cat's coat is marked on its authored model: a pink nose and inner ears on pale coats. */
export const catMarking = (coat: CatCoat): Coat => ({ marking: { ...cat, ...catLooks[coat] }.marking, feline: true, earIn: "#d9a49c",
  nose: coat === "siamese" || coat === "tuxedo" || coat === "solid" ? "#3a2c2a" : "#c98078" });

// The last four slots feather both marking colours into the coat at the edges of a patch.
function transitions(base: string, pigment: string): string[] {
  const a = Number.parseInt(base.slice(1), 16), b = Number.parseInt(pigment.slice(1), 16);
  return [1, 2].map((weight) => "#" + [16, 8, 0].map((shift) => {
    const channel = (((a >> shift) & 255) * (3 - weight) + ((b >> shift) & 255) * weight) / 3;
    return Math.round(channel).toString(16).padStart(2, "0");
  }).join(""));
}

function coatOf(coats: readonly (readonly [string, string, string?])[], eyeList: readonly string[], id: string): { coat: string; palette: Palette } {
  const [coat, first, extra] = pickOf(coats, id, 61);
  return { coat, palette: paletteOf([first, extra ?? first, pickOf(eyeList, id, 62), pickOf(collars, id, 63),
    ...transitions(coat, first), ...transitions(coat, extra ?? first)]) };
}
export const dogCoat = (breed: DogBreed, id: string): { coat: string; palette: Palette } => coatOf(dogCoats[breed], ["#3a2618", "#5a3a22", "#2a1c14"], id);
export const catCoat = (kind: CatCoat, id: string): { coat: string; palette: Palette } =>
  coatOf(catColors[kind], kind === "siamese" ? [catEyes[2]] : catEyes, id);

function ears(m: MeshSink, p: Pet, hx: number, hy: number, sides: number): void {
  const r = p.headR;
  for (const side of [-1, 1]) {
    const z = side * r * .55, paint = p.marking === "points" || p.marking === "tricolor" ? mark : tinted;
    if (p.ears === "flop" || p.ears === "long") {
      const length = p.ears === "long" ? .13 : .08;
      shell(m, "y", [[hx - r * .05, Math.max(.02, hy - r * .4 - length), side * r * .95, .035, .016], [hx - r * .1, hy - r * .2, side * r * .97, .045, .02],
        [hx - r * .2, hy + r * .55, side * r * .78, .03, .02]], paint, sides, .75);
    } else if (p.ears === "fold") {
      shell(m, "x", [[hx - r * .2, hy + r * .78, z * 1.1, .035, .012], [hx + r * .25, hy + r * .62, z * 1.15, .03, .01]], paint, sides, .8);
    } else {
      const [base, tip] = p.ears === "tall" ? [.04, 1.75] : p.ears === "bat" ? [.05, 1.55] : [.032, 1.4];
      shell(m, "y", [[hx - r * .25, hy + r * .55, z, base * .7, base], [hx - r * .3, hy + r * tip, z * 1.15, .006, .006]], paint, 4, 1);
    }
  }
}

function tail(m: MeshSink, p: Pet, cy: number, sides: number, curled: boolean): void {
  const top = cy + p.bodyR * .6, paint = p.marking === "points" ? mark : tinted;
  if (curled && p.tail !== "stub") {
    // Around the haunch and along the flank, on the ground.
    const r = p.tail === "bushy" ? .045 : p.tail === "otter" ? .035 : .022, z = p.bodyW + r * .9;
    limb(m, [-.42, cy, 0, r], [-.38, r, z * .8, r], paint, sides);
    limb(m, [-.38, r, z * .8, r], [-.1, r, z, r * .7], paint, sides);
    if (p.tail === "pompon" || p.tail === "curl") ball(m, -.1, .05, z, .05, .05, .05, p.tail === "curl" ? mark : tinted, sides);
    return;
  }
  switch (p.tail) {
    case "otter": limb(m, [-.42, top, 0, .045], [-.66, cy - .14, 0, .016], paint, sides); return;
    case "bushy": limb(m, [-.42, top, 0, .05], [-.64, cy - .16, 0, .035], paint, sides, .065); return;
    case "curl": limb(m, [-.42, top, 0, .04], [-.48, top + .16, 0, .035], paint, sides, .05); ball(m, -.4, top + .17, 0, .05, .04, .04, mark, sides); return;
    case "up": limb(m, [-.42, top, 0, .03], [-.52, top + .24, 0, .016], paint, sides); return;
    case "thin": limb(m, [-.42, top - .02, 0, .028], [-.68, cy - .08, 0, .01], paint, sides); return;
    case "pompon": limb(m, [-.42, top, 0, .022], [-.47, top + .14, 0, .016], paint, sides); ball(m, -.47, top + .17, 0, .055, .055, .055, tinted, sides); return;
    default: ball(m, -.44, top, 0, .045, .04, .04, paint, sides);
  }
}

function markings(m: MeshSink, p: Pet, cy: number, near: boolean): void {
  const { bodyR: r, bodyW: w } = p, sides = near ? 10 : 6, dots = near ? 1 : .5;
  if (p.marking === "saddle" || p.marking === "tricolor") shell(m, "x", [[-.36, cy + r * .3, 0, w * 1.03, r * .74], [.22, cy + r * .32, 0, w * 1.04, r * .72]],
    p.marking === "tricolor" ? second : mark, sides, .8);
  if (p.marking === "chest" || p.marking === "tricolor") shell(m, "x", [[-.2, cy - r * .4, 0, w * .85, r * .66], [.42, cy - r * .1, 0, w * .7, r * .9]], p.marking === "chest" ? mark : tinted, sides, .8);
  if (p.marking === "spots" || p.marking === "patches") {
    const spots: readonly (readonly [number, number, number])[] = p.marking === "spots"
      ? [[-.3, .7, .3], [-.12, .9, -.4], [.05, .6, .7], [.2, .95, .1], [-.2, .2, .9], [.3, .5, -.8], [-.36, .4, -.6], [.12, .3, -.9], [0, 1, -.1], [-.05, .5, .85]]
      : [[-.2, .8, .4], [.2, .7, -.5], [-.32, .5, -.7]];
    spots.slice(0, Math.ceil(spots.length * dots)).forEach(([x, up, across], i) => {
      const y = cy + r * up * .9, z = across * w * Math.sqrt(Math.max(0, 1 - up * up * .7)), size = p.marking === "spots" ? .028 : .085;
      ball(m, x, y, z, size, size * .45, size, i === 2 && p.marking === "patches" ? second : mark, near ? 8 : 5);
    });
  }
  if (p.marking === "stripes") for (const x of near ? [-.3, -.16, -.02, .12, .26] : [-.25, 0, .2])
    shell(m, "x", [[x - .018, cy, 0, w * 1.02, r * 1.02], [x + .018, cy, 0, w * 1.02, r * 1.02]], mark, sides, .8);
}

// A standing leg from the trunk to the paw: a hind leg's thick thigh, stifle forward and hock back; a foreleg's elbow
// and wrist nearly straight under the shoulder. Bends are fractions of the leg's height, so short breeds keep them.
function leg(m: MeshSink, x: number, z: number, top: number, legH: number, legR: number, hind: boolean, sides: number): void {
  const at = (u: number): number => .045 + (legH - .045) * u;
  const joints: readonly Section[] = hind
    ? [[x, top, z, legR * 1.5, legR * 1.2], [x + .03, at(.6), z, legR * 1.05, legR * .95], [x - .035, at(.25), z, legR * .74, legR * .72], [x - .008, .045, z, legR * .72, legR * .7]]
    : [[x, top, z, legR * 1.25, legR * 1.1], [x - .014, at(.62), z, legR * .92, legR * .88], [x + .004, at(.2), z, legR * .74, legR * .72], [x + .012, .045, z, legR * .74, legR * .72]];
  const [first, , , last] = joints as [Section, Section, Section, Section];
  shell(m, "y", [[first[0], first[1], z, first[3] * .7, first[4] * .7], ...joints, [last[0], last[1] - .01, z, last[3] * .7, last[4] * .7]], tinted, sides, .9);
}

export type PetPose = "standing" | "lying" | "sleeping";

function pet(m: MeshSink, p: Pet, pose: PetPose, near: boolean): void {
  const sides = near ? 10 : 6, { bodyR: r, bodyW: w, headR: hr } = p, rest = pose !== "standing", asleep = pose === "sleeping";
  const legH = rest ? .02 : p.legH, cy = legH + r, legR = Math.max(.03, w * .34);
  // The trunk: a rounded rump over the haunches, a tucked loin, a deep chest and the shoulders rising into the neck.
  shell(m, "x", (near ? [[-.47, cy + .02, 0, w * .42, r * .44], [-.42, cy + .01, 0, w * .86, r * .86], [-.3, cy, 0, w * .98, r * .95],
    [-.12, cy + r * .08, 0, w * .86, r * .8], [.1, cy - r * .02, 0, w * .98, r], [.26, cy - r * .04, 0, w * 1.02, r * 1.06],
    [.38, cy + .02, 0, w * .9, r * .92], [.46, cy + .06, 0, w * .5, r * .52]]
    : [[-.45, cy + .01, 0, w * .55, r * .55], [-.36, cy, 0, w * .92, r * .94], [-.1, cy + r * .06, 0, w * .86, r * .82],
      [.26, cy - r * .03, 0, w, r * 1.04], [.46, cy + .05, 0, w * .5, r * .55]]) as Section[], tinted, sides, .85);
  // Asleep, the chin rests on the forepaws.
  const hx = asleep ? .52 : .55, hy = asleep ? .05 + hr * .94 : cy + r + (rest ? .04 : .09);
  limb(m, [.36, cy + r * .3, 0, w * .72], [hx - hr * .3, hy - hr * .2, 0, hr * .72], tinted, sides);
  ball(m, hx, hy, 0, hr * 1.02, hr * .94, hr * .9, p.marking === "points" ? mark : tinted, near ? 12 : 7);
  if (p.snout > .05) shell(m, "x", [[hx + hr * .4, hy - hr * .3, 0, hr * .52, hr * .46], [hx + hr * .45 + p.snout, hy - hr * .42, 0, hr * .38, hr * .34]], p.muzzle ?? tinted, sides, .8);
  else ball(m, hx + hr * .78, hy - hr * .3, 0, hr * .32, hr * .28, hr * .45, p.muzzle ?? tinted, sides);
  const tip = hx + hr * .45 + Math.max(p.snout, .03);
  ball(m, tip, hy - hr * .36, 0, .02, .018, .026, nose, 6);
  for (const side of [-1, 1]) {
    const ex = hx + hr * .8, ey = hy + hr * .16, ez = side * hr * .44;
    m.box(ex, ey - .012, ez, .014, .026, .026, near ? eyes : pupil);
    if (near) m.box(ex + .006, ey - .01, ez, .006, .022, .008, pupil);
  }
  ears(m, p, hx, hy, sides);
  tail(m, p, cy, sides, asleep);
  markings(m, p, cy, near);
  const paws = p.marking === "points" || p.marking === "chest" ? mark : tinted;
  if (rest) for (const side of [-1, 1]) {
    limb(m, [.28, .05, side * w * .55, legR], [.5, .035, side * w * .5, legR * .85], tinted, sides);
    ball(m, .52, .03, side * w * .5, legR * 1.1, .028, legR, paws, sides);
    ball(m, -.25, .06, side * w * .85, .08, .05, .04, tinted, sides);
  } else for (const x of [-.3, .3]) for (const side of [-1, 1]) {
    leg(m, x, side * w * .52, cy - r * .3, legH, legR, x < 0, near ? 8 : 5);
    ball(m, x + .03, .026, side * w * .52, legR * 1.15, .026, legR * 1.02, paws, sides);
  }
  if (p.fluff === "poodle") {
    ball(m, hx - hr * .1, hy + hr * .65, 0, hr * .75, hr * .5, hr * .7, tinted, sides);
    ball(m, .32, cy + .02, 0, .16, r * 1.15, w * 1.25, tinted, sides);
  }
  if (p.fluff === "long") ball(m, .4, cy + r * .2, 0, .12, r * 1.05, w * 1.3, tinted, sides);
  if (!near) return;
  shell(m, "y", [[.44, hy - hr * .95, 0, w * .66, w * .68], [.45, hy - hr * .82, 0, w * .66, w * .68]], collar, 10, .8);
  if (p.snout <= .05 || p.ears === "up") for (const side of [-1, 1]) for (const k of [-1, 1])
    m.box(tip - .01, hy - hr * .38 + k * .008, side * .07, .006, .003, .1, whisker);
}

/** A dog of a breed, walking, lying down or asleep. */
export const drawDog = (m: MeshSink, breed: DogBreed, pose: PetPose, near: boolean): void => pet(m, { ...dogs[breed], legH: dogLegs(breed) }, pose, near);
/** A cat with a coat pattern, walking, lying down or asleep. */
export const drawCat = (m: MeshSink, coat: CatCoat, pose: PetPose, near: boolean): void => pet(m, { ...cat, ...catLooks[coat] }, pose, near);
