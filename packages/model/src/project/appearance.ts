// How a person looks in the world: hair, hair colour, facial hair, skin, glasses and clothes colours. An author picks
// each in the Look tab, or describes the person in plain words in the profile ("dark curly hair, olive skin, a grey
// hoodie"); a pick wins over the description, and what neither gives stays the body's own seeded look. Looks only.
import { z } from "zod";
import { bodyShapeSchema, complexionSchema, faceShapeSchema, HAIR_CUTS, seedSchema, wearSchema } from "./appearance-shape.ts";

export const HAIR_STYLES = ["bald", "balding", "buzz", "short", "sidepart", "curly", "afro", "bob", "long", "ponytail", "bun",
  "braids", "headscarf"] as const;
export type HairStyleId = (typeof HAIR_STYLES)[number];
export const HAIR_STYLE_NAMES: Readonly<Record<HairStyleId, string>> = {
  bald: "Bald", balding: "Balding", buzz: "Buzz cut", short: "Short", sidepart: "Side parting", curly: "Curly", afro: "Afro",
  bob: "Bob", long: "Long", ponytail: "Ponytail", bun: "Bun", braids: "Braids", headscarf: "Headscarf",
};

export const HAIR_COLORS = {
  black: "#17120f", "dark brown": "#2f2119", brown: "#4b3324", "light brown": "#77543a", auburn: "#7b3520", red: "#a24f2c",
  blonde: "#b89159", "light blonde": "#d8c08e", grey: "#9f9c97", white: "#e4e1db",
} as const;
export type HairColorId = keyof typeof HAIR_COLORS;
export const HAIR_COLOR_IDS = Object.keys(HAIR_COLORS) as HairColorId[];

export const FACIAL_HAIR = ["none", "stubble", "moustache", "goatee", "beard", "full"] as const;
export type FacialHairId = (typeof FACIAL_HAIR)[number];
export const FACIAL_HAIR_NAMES: Readonly<Record<FacialHairId, string>> = {
  none: "Clean shaven", stubble: "Stubble", moustache: "Moustache", goatee: "Goatee", beard: "Short beard", full: "Full beard",
};

// From the palest to the deepest.
export const SKIN_TONES = {
  "very fair": "#f6dcc8", fair: "#efcdb3", light: "#e6bd9c", "light olive": "#d9ab84", olive: "#c99670", tan: "#b9825a",
  "light brown": "#a06a45", brown: "#855333", "dark brown": "#653d25", deep: "#4a2c1a",
} as const;
export type SkinToneId = keyof typeof SKIN_TONES;
export const SKIN_TONE_IDS = Object.keys(SKIN_TONES) as SkinToneId[];

export const GLASSES = ["none", "round", "square", "sun"] as const;
export type GlassesId = (typeof GLASSES)[number];

/** Colours a description may give a garment. */
export const CLOTHES_COLORS = {
  black: "#232326", charcoal: "#3a3b3f", grey: "#7c7d80", "light grey": "#b5b4b0", white: "#efede8", cream: "#e8dfcc",
  beige: "#cdb994", khaki: "#a39468", brown: "#5e4331", tan: "#a87c55", navy: "#25324f", blue: "#3d63a0", "light blue": "#8fb0d4",
  denim: "#4a6283", teal: "#2f7a7a", green: "#3e7a4f", olive: "#5f6439", mustard: "#c99a2e", yellow: "#e2c044", orange: "#d9793a",
  rust: "#9c4a2a", red: "#b23a36", burgundy: "#6b2433", pink: "#d996a6", "dusty pink": "#c49a9a", lilac: "#a995c4", purple: "#6a4a8a",
} as const;
export type ClothesColorId = keyof typeof CLOTHES_COLORS;
export const CLOTHES_COLOR_IDS = Object.keys(CLOTHES_COLORS) as ClothesColorId[];

/** The cut of a top a description names: a sweater or shirt is fitted. */
export const TOP_CUTS = ["fitted", "tee", "hoodie", "dress"] as const;
export type TopCut = (typeof TOP_CUTS)[number];

const keysOf = <T extends Record<string, string>>(record: T): [keyof T & string, ...(keyof T & string)[]] =>
  Object.keys(record) as [keyof T & string, ...(keyof T & string)[]];

export const appearanceSchema = z.strictObject({
  // The person in plain words, as the profile gives it.
  description: z.string().optional(),
  hair: z.enum(HAIR_STYLES).optional(),
  hairColor: z.enum(keysOf(HAIR_COLORS)).optional(),
  facialHair: z.enum(FACIAL_HAIR).optional(),
  skin: z.enum(keysOf(SKIN_TONES)).optional(),
  glasses: z.enum(GLASSES).optional(),
  // A customizable adult base (person.character custom/woman or custom/man, appearance-custom.ts): the seed that fills
  // every field below nobody set, then face and body proportions, complexion, hair cut and wardrobe colours.
  seed: seedSchema.optional(),
  face: faceShapeSchema.optional(),
  body: bodyShapeSchema.optional(),
  complexion: complexionSchema.optional(),
  hairCut: z.enum(HAIR_CUTS).optional(),
  wear: wearSchema.optional(),
});
export type Appearance = z.infer<typeof appearanceSchema>;

/** What a look takes from a profile: every field optional, unset left to the body's own seed. */
export interface AppearancePicks {
  hair?: HairStyleId;
  hairColor?: HairColorId;
  facialHair?: FacialHairId;
  skin?: SkinToneId;
  glasses?: GlassesId;
  top?: ClothesColorId;
  topCut?: TopCut;
  bottom?: ClothesColorId;
  shoes?: ClothesColorId;
  /** How much taller than its build the body stands: 1 is its own height. */
  height?: number;
}

// Words, longest first, so "light brown" is read before "brown". Each pattern is matched on whole words.
const phrases = <T,>(entries: readonly (readonly [string, T])[]): (readonly [RegExp, T])[] =>
  [...entries].sort((a, b) => b[0].length - a[0].length).map(([words, value]) => [new RegExp("\\b" + words.replace(/ /g, "[ -]") + "\\b", "i"), value]);

const hairWords = phrases<HairStyleId>([["bald", "bald"], ["shaved head", "bald"], ["balding", "balding"], ["receding", "balding"],
  ["buzz", "buzz"], ["buzzed", "buzz"], ["crew cut", "buzz"], ["cropped", "short"], ["short", "short"], ["side parting", "sidepart"],
  ["side part", "sidepart"], ["parted", "sidepart"], ["curly", "curly"], ["curls", "curly"], ["wavy", "curly"], ["afro", "afro"],
  ["bob", "bob"], ["shoulder length", "bob"], ["long", "long"], ["ponytail", "ponytail"], ["bun", "bun"], ["topknot", "bun"],
  ["braids", "braids"], ["plaits", "braids"], ["headscarf", "headscarf"], ["hijab", "headscarf"]]);
const hairColorWords = phrases<HairColorId>([["black", "black"], ["jet", "black"], ["dark brown", "dark brown"], ["dark", "dark brown"],
  ["brunette", "dark brown"], ["brown", "brown"], ["chestnut", "brown"], ["light brown", "light brown"], ["mousy", "light brown"],
  ["auburn", "auburn"], ["red", "red"], ["ginger", "red"], ["blonde", "blonde"], ["blond", "blonde"], ["fair", "light blonde"],
  ["light blonde", "light blonde"], ["platinum", "light blonde"], ["grey", "grey"], ["gray", "grey"], ["greying", "grey"],
  ["silver", "grey"], ["salt and pepper", "grey"], ["white", "white"]]);
const facialWords = phrases<FacialHairId>([["clean shaven", "none"], ["stubble", "stubble"], ["unshaven", "stubble"],
  ["moustache", "moustache"], ["mustache", "moustache"], ["goatee", "goatee"], ["beard", "beard"], ["short beard", "beard"],
  ["full beard", "full"], ["bushy beard", "full"], ["long beard", "full"]]);
const skinWords = phrases<SkinToneId>([["very fair", "very fair"], ["pale", "very fair"], ["fair", "fair"], ["light", "light"],
  ["light olive", "light olive"], ["olive", "olive"], ["tan", "tan"], ["tanned", "tan"], ["light brown", "light brown"],
  ["brown", "brown"], ["dark brown", "dark brown"], ["dark", "dark brown"], ["deep", "deep"], ["black", "deep"]]);
const glassesWords = phrases<GlassesId>([["glasses", "square"], ["spectacles", "square"], ["round glasses", "round"],
  ["round rimmed", "round"], ["wire rimmed", "round"], ["sunglasses", "sun"], ["shades", "sun"]]);
const colorWords = phrases<ClothesColorId>((CLOTHES_COLOR_IDS.map((id) => [id, id] as const) as (readonly [string, ClothesColorId])[])
  .concat([["gray", "grey"], ["dark grey", "charcoal"], ["maroon", "burgundy"], ["wine", "burgundy"], ["camel", "tan"],
    ["mint", "teal"], ["sky blue", "light blue"], ["jeans", "denim"], ["ochre", "mustard"], ["sand", "beige"], ["off white", "cream"]]));
type Worn = "top" | "bottom" | "shoes";
const garmentWords = phrases<readonly [Worn, TopCut | undefined]>([["shirt", ["top", "fitted"]], ["t shirt", ["top", "tee"]],
  ["tee", ["top", "tee"]], ["vest", ["top", "tee"]], ["sweater", ["top", "fitted"]], ["jumper", ["top", "fitted"]],
  ["cardigan", ["top", "fitted"]], ["blouse", ["top", "fitted"]], ["top", ["top", undefined]], ["sweatshirt", ["top", "hoodie"]],
  ["hoodie", ["top", "hoodie"]], ["dress", ["top", "dress"]], ["trousers", ["bottom", undefined]], ["pants", ["bottom", undefined]],
  ["jeans", ["bottom", undefined]], ["leggings", ["bottom", undefined]], ["joggers", ["bottom", undefined]],
  ["sweatpants", ["bottom", undefined]], ["track pants", ["bottom", undefined]], ["shorts", ["bottom", undefined]],
  ["skirt", ["bottom", undefined]], ["slippers", ["shoes", undefined]], ["trainers", ["shoes", undefined]],
  ["sneakers", ["shoes", undefined]], ["shoes", ["shoes", undefined]], ["boots", ["shoes", undefined]], ["sandals", ["shoes", undefined]]]);

const first = <T>(text: string, words: readonly (readonly [RegExp, T])[]): T | undefined => words.find(([pattern]) => pattern.test(text))?.[1];

// The clauses of a description: split at commas, semicolons, full stops and "and" or "with", so each holds one thing.
const clauses = (text: string): string[] => text.split(/[,;.]|\b(?:and|with|in|over|under)\b/i).map((part) => part.trim()).filter(Boolean);

/** What a plain-words description gives a look: a clause naming hair gives its style and colour, one naming skin its
 * tone, a beard or glasses theirs, and a colour before a garment that garment's colour ("a mustard cardigan"). */
export function describedAppearance(text: string | undefined): AppearancePicks {
  const picks: AppearancePicks = {};
  const put = <K extends keyof AppearancePicks>(key: K, value: AppearancePicks[K] | undefined): void => {
    if (value !== undefined && picks[key] === undefined) picks[key] = value;
  };
  for (const clause of clauses(text ?? "")) {
    if (/\b(hair|haired|curls|ponytail|bun|braids|plaits|bob|afro|bald|balding|buzz|crew cut|headscarf|hijab)\b/i.test(clause)) {
      put("hair", first(clause, hairWords));
      if (/\b(hair|haired|curls|ponytail|bun|braids|bob)\b/i.test(clause)) put("hairColor", first(clause, hairColorWords));
      continue;
    }
    if (/\b(skin|skinned|complexion)\b/i.test(clause)) { put("skin", first(clause, skinWords)); continue; }
    if (/\b(beard|moustache|mustache|goatee|stubble|unshaven|shaven)\b/i.test(clause)) { put("facialHair", first(clause, facialWords)); continue; }
    if (/\b(glasses|spectacles|sunglasses|shades)\b/i.test(clause)) { put("glasses", first(clause, glassesWords)); continue; }
    const worn = first(clause, garmentWords);
    if (!worn) continue;
    const [slot, cut] = worn;
    if (slot === "top") put("topCut", cut);
    put(slot, first(clause, colorWords));
  }
  return picks;
}

/** A person's look as their profile gives it: the description, then every pick made by hand over it. */
export const PICKED = ["hair", "hairColor", "facialHair", "skin", "glasses"] as const;
/** How far a body's height control (-1 to 1) moves its height. */
export const HEIGHT_RANGE = 0.08;

export function appearanceOf(person: { appearance?: Appearance | undefined }): AppearancePicks {
  const appearance = person.appearance ?? {};
  const picks = describedAppearance(appearance.description);
  for (const key of PICKED) if (appearance[key] !== undefined) Object.assign(picks, { [key]: appearance[key] });
  const height = appearance.body?.height;
  if (height) picks.height = 1 + HEIGHT_RANGE * height;
  return picks;
}

/** The appearance with one field set, or cleared back to the profile when `value` is empty; undefined once nothing
 *  is left. A value the field does not allow leaves the appearance as it was. */
export function withAppearance(appearance: Appearance | undefined, field: (typeof PICKED)[number] | "description" | "hairCut", value: string): Appearance | undefined {
  const next: Record<string, unknown> = { ...appearance, [field]: value.trim() || undefined };
  if (!next[field]) delete next[field];
  const parsed = appearanceSchema.safeParse(next);
  if (!parsed.success) return appearance;
  return Object.keys(parsed.data).length ? parsed.data : undefined;
}
