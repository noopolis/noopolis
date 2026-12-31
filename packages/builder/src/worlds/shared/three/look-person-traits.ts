// Who a person in the people look is, drawn from their id: age, build and height, face, hair, clothes, what they carry
// and their own colours. Every trait is seeded on its own, so the same id always looks the same and a crowd never
// repeats a whole person. Shapes come from a few dozen shared parts; skin, hair, clothes and shoes are the body's
// palette (look-palette.ts), so they vary freely at no cost.
import { CLOTHES_COLORS, HAIR_COLORS, SKIN_TONES, type FacialHairId, type GlassesId, type HairStyleId, type OutfitId } from "@noopolis/model";
import { metres } from "../layout/index.ts";
import { pickOf, paletteOf, unitOf, type Palette } from "./look-kit.ts";
import type { Presentation, ProfileLook, WindowOutfit } from "../../core/index.ts";

export type Age = "child" | "adult" | "elder";
export type PersonPose = "standing" | "seated" | "sleeping";
export type Build = "slim" | "average" | "broad" | "heavy" | "tall" | "short";
export type Physique = Exclude<Build, "tall" | "short"> | "curvy";
export type Garment = "fitted" | "tee" | "hoodie" | "jacket" | "coat" | "dress" | "skirt";
export type HeadShape = "round" | "oval" | "square" | "long";
export type HairStyle = HairStyleId;
export type Hat = "none" | "cap" | "beanie" | "brim" | "flatcap";
export type Beard = FacialHairId;
export type Eyes = "dot" | "round" | "almond" | "narrow" | "wide";
export type Brows = "thin" | "thick" | "arched" | "straight";
export type Nose = "button" | "straight" | "broad" | "long" | "small";
export type Mouth = "smile" | "flat" | "grin" | "small" | "full";
export type Glasses = GlassesId;
export type Bag = "none" | "backpack" | "shoulder" | "tote" | "briefcase";

export interface Person {
  age: Age;
  // A woman or a man: from the profile when it says, else from the id.
  presents: Presentation;
  build: Build;
  physique: Physique;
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
  // Whether the profile names the top's cut, which an outfit's plain top then keeps (look-person-dress.ts).
  ownCut: boolean;
  // Skin, hair, lower clothes, accent (coat, hat, bag), sleeves, shins, shoes and eyes: the palette slots 1 to 8.
  palette: Palette;
  // Height against the classic robot.
  scale: number;
  // A waist apron over the front of the legs (the Clothing apron).
  apron?: boolean;
  diner?: boolean;
  // A tray carried at the waist in the right hand (worn-look.ts momentLook).
  tray?: "full" | "empty";
  // Underwear (the Clothing bra and briefs): the people look paints the body's skin with an opaque bra and briefs over
  // it (look-authored-person.ts), the shins stockinged or bare.
  lingerie?: { stockings: boolean; outfit?: WindowOutfit };
  // Seated indoors: the coat, bag and hat put by on the chair behind them, in the accent colour.
  putBy?: { coat: boolean; bag: Bag; hat?: Hat };
  // A period skin's Roman outfit on a human body (look-person-period.ts).
  period?: OutfitId;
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
// Hair, brows, eyes, mouths and clothes by presentation and age, so women and men read apart at a glance.
const hairOf: Readonly<Record<Presentation, Readonly<Record<Age, Weighted<HairStyle>>>>> = {
  woman: {
    adult: [["long", 8], ["bob", 5], ["ponytail", 4], ["bun", 4], ["braids", 2], ["curly", 3], ["afro", 2], ["headscarf", 2]],
    child: [["ponytail", 4], ["bob", 4], ["long", 3], ["braids", 2], ["bun", 2], ["curly", 2], ["afro", 1]],
    elder: [["bun", 4], ["bob", 4], ["curly", 3], ["short", 2], ["headscarf", 1]],
  },
  man: {
    adult: [["short", 8], ["sidepart", 4], ["buzz", 4], ["bald", 2], ["balding", 2], ["curly", 3], ["afro", 2], ["ponytail", 1]],
    child: [["short", 6], ["sidepart", 2], ["curly", 3], ["afro", 1], ["buzz", 2]],
    elder: [["bald", 3], ["balding", 4], ["short", 4], ["sidepart", 3], ["curly", 1]],
  },
};
const garmentsOf: Readonly<Record<Presentation, Readonly<Record<Age, Weighted<Garment>>>>> = {
  woman: {
    adult: [["fitted", 4], ["tee", 3], ["hoodie", 1], ["jacket", 2], ["coat", 3], ["dress", 3], ["skirt", 3]],
    child: [["tee", 4], ["hoodie", 2], ["fitted", 1], ["dress", 3], ["jacket", 1]],
    elder: [["fitted", 2], ["jacket", 2], ["coat", 4], ["skirt", 3], ["dress", 2]],
  },
  man: {
    adult: [["fitted", 5], ["tee", 4], ["hoodie", 2], ["jacket", 3], ["coat", 3]],
    child: [["tee", 5], ["hoodie", 3], ["fitted", 2], ["jacket", 1]],
    elder: [["fitted", 3], ["jacket", 4], ["coat", 4]],
  },
};
const hats: Weighted<Hat> = [["none", 20], ["cap", 2], ["beanie", 2], ["brim", 1], ["flatcap", 1]];
const bags: Weighted<Bag> = [["none", 9], ["backpack", 3], ["shoulder", 3], ["tote", 2], ["briefcase", 1]];

const elderAt = 65;
const garmentOfCut = { fitted: "fitted", tee: "tee", hoodie: "hoodie", dress: "dress" } as const;

/** A person's look from their id: children from the children's traits, everyone else an adult or an elder; a woman or
 * a man, their age, hair, skin, glasses and clothes colours as their profile gives them (live-presentation.ts), the
 * rest as their id falls. */
export function personOf(id: string, child: boolean, profile?: ProfileLook): Person {
  const years = child ? undefined : profile?.years, picks = profile?.picks ?? {};
  const elder = years !== undefined ? years >= elderAt : !child && unitOf(id, 21) < .18, age: Age = child ? "child" : elder ? "elder" : "adult";
  const presents: Presentation = profile?.presents ?? (unitOf(id, 51) < .5 ? "woman" : "man"), woman = presents === "woman";
  const build = weighted(child ? kidBuilds : builds, id, 22);
  const garment = picks.topCut ? garmentOfCut[picks.topCut] : weighted(garmentsOf[presents][age], id, 23);
  const hair = picks.hair ?? weighted(hairOf[presents][age], id, 24);
  const covered = hair === "headscarf" || hair === "afro";
  const hat = covered || child ? "none" : weighted(hats, id, 25);
  const beard: Beard = picks.facialHair ?? (child || woman || unitOf(id, 26) > .32 || hair === "ponytail" ? "none"
    : pickOf(["moustache", "goatee", "beard", "full", "stubble", "stubble"] as const, id, 27));
  const skin = picks.skin ? SKIN_TONES[picks.skin] : pickOf(skinTones, id, 28);
  // Grey comes with age: an elder's always, and more often past fifty.
  const grey = elder || (years !== undefined && years >= 50 && unitOf(id, 29) < (years - 45) / 20);
  const hairColor = picks.hairColor ? HAIR_COLORS[picks.hairColor] : grey ? pickOf(greyHair, id, 30) : pickOf(naturalHair, id, 30);
  const shirt = picks.top ? CLOTHES_COLORS[picks.top] : pickOf(shirtColors, id, 31);
  const lower = picks.bottom ? CLOTHES_COLORS[picks.bottom] : pickOf(lowerColors, id, 32), accent = pickOf(accentColors, id, 33);
  const shortSleeves = garment === "tee" || (garment === "dress" && unitOf(id, 34) < .5);
  const bareShins = garment === "dress" || garment === "skirt" || (!picks.bottom && unitOf(id, 35) < (child ? .45 : .12));
  const tights = bareShins && garment !== "tee" && unitOf(id, 36) < .3;
  const diner = id === "max-blackwood" && !child && hair === "long" && picks.topCut === "dress";
  const height = build === "tall" ? 1.3 : build === "short" ? 1.1 : build === "slim" ? 1.2 : 1.17;
  return {
    age, presents, build, garment, hair, hat, beard,
    // Keep the five original groups of shared meshes, including one for tall and average adults.
    physique: build === "tall" ? "average" : build === "short" ? "curvy" : build,
    shape: woman ? pickOf(["round", "oval", "oval"] as const, id, 37) : pickOf(["round", "oval", "square", "long"] as const, id, 37),
    eyes: child ? pickOf(["round", "wide", "dot"] as const, id, 38)
      : woman ? pickOf(["almond", "round", "wide", "almond"] as const, id, 38) : pickOf(["dot", "round", "almond", "narrow"] as const, id, 38),
    brows: woman ? pickOf(["thin", "arched", "arched"] as const, id, 39) : pickOf(["thick", "straight", "thick", "arched"] as const, id, 39),
    nose: woman ? pickOf(["button", "straight", "small", "small"] as const, id, 40) : pickOf(["straight", "broad", "long", "button"] as const, id, 40),
    mouth: woman ? pickOf(["full", "smile", "small", "full"] as const, id, 41) : pickOf(["smile", "flat", "grin", "small"] as const, id, 41),
    glasses: picks.glasses ?? (unitOf(id, 42) < (elder ? .5 : child ? .08 : .2) ? pickOf(["round", "square", "square", "sun"] as const, id, 43) : "none"),
    bag: id.startsWith("driver/") ? "none" : child ? (unitOf(id, 44) < .45 ? "backpack" : "none") : weighted(bags, id, 44),
    cane: !id.startsWith("driver/") && elder && unitOf(id, 45) < .45,
    scarf: !child && garment !== "hoodie" && unitOf(id, 46) < .16,
    shirt, ownCut: !!picks.topCut,
    palette: paletteOf([skin, hairColor, lower, accent, shortSleeves || diner ? skin : garment === "jacket" || garment === "coat" ? accent : shirt,
      tights ? pickOf(["#2a2a2e", "#5a3a3a", "#3a3f55"] as const, id, 47) : bareShins ? skin : lower,
      picks.shoes ? CLOTHES_COLORS[picks.shoes] : pickOf(shoeColors, id, 48), pickOf(eyeColors, id, 49)]),
    // A child of about seven stands near 1.2 m, seven tenths of an adult; adults grow a little to keep their height
    // under a real-sized head (look-people.ts headScale).
    ...(diner && { diner: true }),
    scale: diner ? metres(1.57) / 1.00323 : (child ? .84 : (elder ? height * .96 : height) * 1.04) * (1 + (unitOf(id, 50) - .5) * .06),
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

/** The frame of a build at an age. Tall and short people share the average and slim shapes at their own height; a
 * woman's frame is narrower at the shoulders and waist and fuller at the hips. */
export function frameOf(build: Build, age: Age, presents: Presentation = "man"): Frame {
  const shape = build === "tall" ? "average" : build === "short" ? "slim" : build;
  const [legR0, hip0, chest0, belly, armR0] = shapes[shape];
  const her = presents === "woman" && age !== "child";
  const legR = her ? legR0 * .96 : legR0, hip = her ? hip0 * 1.06 : hip0, chest = her ? chest0 * .9 : chest0, armR = her ? armR0 * .86 : armR0;
  const kid = age === "child" ? .86 : 1, head = age === "child" ? 1.14 : 1;
  const shoulder = chest * kid * 1.04;
  const armZ = shoulder + armR * kid + .006;
  return {
    legZ: hip * kid * .52, legR: legR * kid, hip: hip * kid, waist: (hip * (her ? .78 : .9) + belly * .6) * kid, chest: chest * kid, shoulder,
    depth: (.085 + belly * .3) * kid * (her ? .94 : 1), belly: belly * kid, armZ, armR: armR * kid, neck: .8,
    headY: .8 + .1 * head + .035, headR: [.09 * head, .1 * head, .082 * head], tune: shoulder + .003,
  };
}

/** The height in the person frame where a seated body meets its seat: the underside of its thighs. */
export const seatContact = (f: Frame): number => .42 - f.legR * 1.2;

/** The key of a person's body shape (build, age and presentation) for shared parts. */
export const frameKey = (build: Build, age: Age, presents: Presentation = "man"): string =>
  (build === "tall" ? "average" : build === "short" ? "slim" : build) + (age === "child" ? "/kid" : presents === "woman" ? "/f" : "");

/** All a shared part is shaped by belongs in its name: else it takes the shape of whoever was seen first. */
export function sharedShape(name: string, { age, presents, shape }: Pick<Person, "age" | "presents" | "shape">, onHead: boolean): string {
  if (name === "coat" || name === "jacket") return "/" + age + (age === "adult" ? "/" + presents : "");
  return onHead && name !== "head" && age !== "child" ? "/" + (shape === "round" || shape === "long" ? shape : "even") : "";
}
