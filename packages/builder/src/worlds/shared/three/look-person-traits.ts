// Who a person in the people look is, drawn from their id: age, build and height, face, hair, clothes, what they carry
// and their own colours. Every trait is seeded on its own, so the same id always looks the same and a crowd never
// repeats a whole person. Shapes come from a few dozen shared parts; skin, hair, clothes and shoes are the body's
// palette (look-palette.ts), so they vary freely at no cost.
import { pickOf, paletteOf, unitOf, type Palette } from "./look-kit.ts";

export type Age = "child" | "adult" | "elder";
export type Build = "slim" | "average" | "broad" | "heavy" | "tall" | "short";
export type Garment = "fitted" | "tee" | "hoodie" | "jacket" | "coat" | "dress" | "skirt";
export type HeadShape = "round" | "oval" | "square" | "long";
export type HairStyle = "bald" | "fringe" | "buzz" | "short" | "sidepart" | "spiky" | "curly" | "afro" | "bob" | "long" | "ponytail"
  | "bun" | "braids" | "locs" | "headscarf";
export type Hat = "none" | "cap" | "beanie" | "brim" | "flatcap";
export type Beard = "none" | "mustache" | "goatee" | "full";
export type Eyes = "dot" | "round" | "almond" | "narrow" | "wide";
export type Brows = "thin" | "thick" | "arched" | "straight";
export type Nose = "button" | "straight" | "broad" | "long" | "small";
export type Mouth = "smile" | "flat" | "grin" | "small" | "full";
export type Glasses = "none" | "round" | "square" | "sun";
export type Bag = "none" | "backpack" | "shoulder" | "tote" | "briefcase";

export interface Person {
  age: Age;
  build: Build;
  garment: Garment;
  shape: HeadShape;
  hair: HairStyle;
  hat: Hat;
  beard: Beard;
  eyes: Eyes;
  brows: Brows;
  nose: Nose;
  mouth: Mouth;
  glasses: Glasses;
  bag: Bag;
  cane: boolean;
  scarf: boolean;
  // The shirt, the instance paint.
  shirt: string;
  // Skin, hair, lower clothes, accent (coat, hat, bag), sleeves, shins, shoes and eyes: the palette slots 1 to 8.
  palette: Palette;
  // Height against the classic robot.
  scale: number;
}

type Weighted<T> = readonly (readonly [T, number])[];
function weighted<T>(table: Weighted<T>, id: string, salt: number): T {
  const total = table.reduce((sum, [, w]) => sum + w, 0);
  let roll = unitOf(id, salt) * total;
  for (const [value, w] of table) if ((roll -= w) < 0) return value;
  return table[0]![0];
}

// Fourteen skin tones from the palest to the deepest, every one equally likely.
export const skinTones = ["#fbe3d0", "#f4d3ba", "#edc4a3", "#e4b28c", "#d9a077", "#cc8f64", "#bd7d53", "#aa6b44",
  "#985b38", "#844b2d", "#6f3d24", "#5b311d", "#482617", "#3a1e12"] as const;
const naturalHair = ["#16110f", "#241a15", "#33251c", "#4a3323", "#64452d", "#835c37", "#a77d4a", "#c9a466", "#e0c98f",
  "#8f3f22", "#b4572a"] as const;
const greyHair = ["#d9d6d0", "#bdbab4", "#efece6", "#9d9a95", "#cfc7b8"] as const;
const dyedHair = ["#c25a9a", "#4a7ac2", "#3e9f8a", "#8a5ac2", "#d0466a"] as const;
const lowerColors = ["#2f3b55", "#46607e", "#6d8bb0", "#2b2b2e", "#5b5e63", "#8a7a5a", "#5a4636", "#3b4a33", "#6b2f35",
  "#c9b99a", "#1f2a44", "#7d6a8f", "#a35a3a"] as const;
const accentColors = ["#b98a5a", "#2a2a2e", "#1f2a44", "#4b5a3a", "#7a2f35", "#8c8c88", "#c9a23a", "#a8432f", "#3f6f7a",
  "#e8e2d6", "#6a4b8a", "#d27c4a"] as const;
const shoeColors = ["#2a2522", "#efebe4", "#6b4a2e", "#3c4a5c", "#9a2f2f", "#c9c3b8", "#1d1d20"] as const;
const eyeColors = ["#3a2618", "#2a1c14", "#5a3a22", "#3f6a8f", "#4f7a4a", "#6b6a5a"] as const;
export const shirtColors = ["#3f6fb0", "#c9453f", "#e0b13a", "#3e8f62", "#efe9dc", "#2f3438", "#8a5aa8", "#e07a3e",
  "#5bb0c8", "#b8475f", "#6b7d3a", "#d99aa5", "#2e4a7a", "#9c8466", "#f2d24b", "#47a39a", "#f4f1ea", "#3b3b40",
  "#c77d9e", "#7fa8d6"] as const;

const builds: Weighted<Build> = [["slim", 3], ["average", 5], ["broad", 2], ["heavy", 2], ["tall", 2], ["short", 2]];
const kidBuilds: Weighted<Build> = [["slim", 3], ["average", 3], ["heavy", 1]];
const adultHair: Weighted<HairStyle> = [["short", 6], ["sidepart", 3], ["buzz", 3], ["bald", 2], ["spiky", 1], ["curly", 3],
  ["afro", 2], ["bob", 3], ["long", 5], ["ponytail", 3], ["bun", 3], ["braids", 2], ["locs", 2], ["headscarf", 2], ["fringe", 2]];
const kidHair: Weighted<HairStyle> = [["short", 4], ["spiky", 2], ["curly", 3], ["afro", 1], ["bob", 2], ["ponytail", 3],
  ["bun", 2], ["braids", 2], ["long", 2], ["fringe", 2]];
const elderHair: Weighted<HairStyle> = [["bald", 3], ["fringe", 3], ["short", 4], ["sidepart", 2], ["bun", 3], ["bob", 2],
  ["curly", 2], ["headscarf", 1]];
const garments: Weighted<Garment> = [["fitted", 4], ["tee", 4], ["hoodie", 2], ["jacket", 3], ["coat", 3], ["dress", 2], ["skirt", 2]];
const kidGarments: Weighted<Garment> = [["tee", 5], ["hoodie", 3], ["fitted", 2], ["dress", 2], ["jacket", 1]];
const elderGarments: Weighted<Garment> = [["fitted", 3], ["jacket", 3], ["coat", 4], ["skirt", 2], ["dress", 1]];
const hats: Weighted<Hat> = [["none", 20], ["cap", 2], ["beanie", 2], ["brim", 1], ["flatcap", 1]];
const bags: Weighted<Bag> = [["none", 9], ["backpack", 3], ["shoulder", 3], ["tote", 2], ["briefcase", 1]];

/** A person's look from their id: children from the children's traits, everyone else an adult or an elder. */
export function personOf(id: string, child: boolean): Person {
  const elder = !child && unitOf(id, 21) < .18, age: Age = child ? "child" : elder ? "elder" : "adult";
  const build = weighted(child ? kidBuilds : builds, id, 22);
  const garment = weighted(child ? kidGarments : elder ? elderGarments : garments, id, 23);
  const hair = weighted(child ? kidHair : elder ? elderHair : adultHair, id, 24);
  const covered = hair === "headscarf" || hair === "afro";
  const hat = covered || child ? "none" : weighted(hats, id, 25);
  const beard = child || unitOf(id, 26) > .22 || ["long", "ponytail", "bun", "braids", "bob"].includes(hair) ? "none"
    : pickOf(["mustache", "goatee", "full", "full"] as const, id, 27);
  const skin = pickOf(skinTones, id, 28);
  const dyed = age === "adult" && unitOf(id, 29) < .05;
  const hairColor = elder ? pickOf(greyHair, id, 30) : dyed ? pickOf(dyedHair, id, 30) : pickOf(naturalHair, id, 30);
  const shirt = pickOf(shirtColors, id, 31), lower = pickOf(lowerColors, id, 32), accent = pickOf(accentColors, id, 33);
  const shortSleeves = garment === "tee" || (garment === "dress" && unitOf(id, 34) < .5);
  const bareShins = garment === "dress" || garment === "skirt" || unitOf(id, 35) < (child ? .45 : .12);
  const tights = bareShins && garment !== "tee" && unitOf(id, 36) < .3;
  const height = build === "tall" ? 1.3 : build === "short" ? 1.1 : build === "slim" ? 1.2 : 1.17;
  return {
    age, build, garment, hair, hat, beard,
    shape: pickOf(["round", "oval", "square", "long"] as const, id, 37),
    eyes: child ? pickOf(["round", "wide", "dot"] as const, id, 38) : pickOf(["dot", "round", "almond", "narrow", "wide"] as const, id, 38),
    brows: pickOf(["thin", "thick", "arched", "straight"] as const, id, 39),
    nose: pickOf(["button", "straight", "broad", "long", "small"] as const, id, 40),
    mouth: pickOf(["smile", "flat", "grin", "small", "full"] as const, id, 41),
    glasses: unitOf(id, 42) < (elder ? .5 : child ? .08 : .2) ? pickOf(["round", "square", "square", "sun"] as const, id, 43) : "none",
    bag: child ? (unitOf(id, 44) < .45 ? "backpack" : "none") : weighted(bags, id, 44),
    cane: elder && unitOf(id, 45) < .45,
    scarf: !child && garment !== "hoodie" && unitOf(id, 46) < .16,
    shirt,
    palette: paletteOf([skin, hairColor, lower, accent, shortSleeves ? skin : garment === "jacket" || garment === "coat" ? accent : shirt,
      tights ? pickOf(["#2a2a2e", "#5a3a3a", "#3a3f55"] as const, id, 47) : bareShins ? skin : lower,
      pickOf(shoeColors, id, 48), pickOf(eyeColors, id, 49)]),
    scale: (child ? 1.05 : elder ? height * .96 : height) * (1 + (unitOf(id, 50) - .5) * .06),
  };
}

// The proportions of a build in the person frame (feet at 0, hips at 0.44, shoulders near 0.78), in model metres.
export interface Frame {
  legZ: number; legR: number; hip: number; waist: number; chest: number; shoulder: number; depth: number; belly: number;
  armZ: number; armR: number; neck: number; headY: number; headR: readonly [x: number, y: number, z: number];
  // Where arms begin across the body, for the walk (body-gait.ts person kind): past the torso, inside the arms.
  tune: number;
}

const shapes: Readonly<Record<Exclude<Build, "tall" | "short">, readonly [legR: number, hip: number, chest: number, belly: number, armR: number]>> = {
  slim: [.042, .1, .115, 0, .034], average: [.048, .115, .135, .005, .04], broad: [.052, .12, .16, .01, .047], heavy: [.06, .14, .165, .045, .052],
};

/** The frame of a build at an age. Tall and short people share the average and slim shapes at their own height. */
export function frameOf(build: Build, age: Age): Frame {
  const shape = build === "tall" ? "average" : build === "short" ? "slim" : build;
  const [legR, hip, chest, belly, armR] = shapes[shape];
  const kid = age === "child" ? .86 : 1, head = age === "child" ? 1.14 : 1;
  const shoulder = chest * kid * 1.04;
  const armZ = shoulder + armR * kid + .006;
  return {
    legZ: hip * kid * .52, legR: legR * kid, hip: hip * kid, waist: (hip * .9 + belly * .6) * kid, chest: chest * kid, shoulder,
    depth: (.085 + belly * .3) * kid, belly: belly * kid, armZ, armR: armR * kid, neck: .8,
    headY: .8 + .1 * head + .035, headR: [.09 * head, .1 * head, .082 * head], tune: shoulder + .003,
  };
}

/** The height in the person frame where a seated body meets its seat: the underside of its thighs. */
export const seatContact = (f: Frame): number => .42 - f.legR * 1.2;

/** The key of a person's body shape (build and age) for shared parts. */
export const frameKey = (build: Build, age: Age): string =>
  (build === "tall" ? "average" : build === "short" ? "slim" : build) + (age === "child" ? "/kid" : "");
