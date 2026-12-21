// How a person wearing a customizable adult base looks (noopolis.person-custom.v1, appearance-shape.ts): a seed fills
// every field, then each field the author set wins. Unseeded, the seed comes from the person's id, so a person keeps
// one face across saves without storing anything. The live 3D body and the portrait preview both draw what
// `customLook` returns. Adults only: a minor never wears a custom base. Looks only.
import { isMinor } from "./age.ts";
import { appearanceSchema, CLOTHES_COLORS, HAIR_COLORS, SKIN_TONES, type Appearance, type ClothesColorId, type HairColorId, type SkinToneId } from "./appearance.ts";
import { BODY_CONTROLS, FACE_CONTROLS, HAIR_CUTS, IDENTITY_COUNT, IDENTITY_LIMIT, IDENTITY_REACH, WEAR_SLOTS, type BodyControl, type FaceControl, type HairCut,
  type WearLayer, type WearSlot } from "./appearance-shape.ts";
import type { Person } from "./schema.ts";

export const CUSTOM_BASES = { "custom/woman": "woman", "custom/man": "man" } as const;
export type CustomBase = keyof typeof CUSTOM_BASES;
export const isCustomBase = (id: string | undefined): id is CustomBase => id !== undefined && id in CUSTOM_BASES;

/** Everything a custom base needs to draw one person: every field resolved. */
export interface CustomLook {
  base: CustomBase;
  seed: number;
  face: Record<FaceControl, number>;
  identity: number[];
  body: Record<BodyControl, number>;
  skin: string;
  shade: number;
  undertone: number;
  hairCut: HairCut;
  hairColor: string;
  wear: Record<WearSlot, string>;
  layers: WearLayer[];
}

/** A uint32 hash of a string (FNV-1a), the seed a person gets from its id. */
export function seedOf(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h >>> 0;
}

/** A seeded stream of numbers in [0, 1) (mulberry32). */
function stream(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let x = Math.imul(state ^ (state >>> 15), 1 | state);
    x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

const round = (v: number): number => Math.round(v * 1000) / 1000;
const clamp = (v: number, limit: number): number => round(Math.max(-limit, Math.min(limit, v)));

// A near-normal draw (the mean of three uniforms, spread to unit variance).
const normal = (next: () => number): number => (next() + next() + next() - 1.5) * 2;
function pick<T>(next: () => number, items: readonly T[]): T {
  const item = items[Math.floor(next() * items.length) % items.length];
  if (item === undefined) throw new Error("pick from an empty list");
  return item;
}

const CUTS: Readonly<Record<"woman" | "man", readonly HairCut[]>> = {
  woman: ["bob02", "bob02", "ponytail01", "ponytail01", "short04", "short03-side", "short02-swept"],
  man: ["short04", "short04", "short02", "short03", "short03-side", "short02-swept", "bald"],
};
const TOPS: readonly ClothesColorId[] = ["white", "cream", "light blue", "navy", "grey", "teal", "mustard", "rust", "burgundy", "olive", "dusty pink", "charcoal"];
const BOTTOMS: readonly ClothesColorId[] = ["denim", "navy", "charcoal", "black", "khaki", "beige", "brown", "grey"];
const SHOES: readonly ClothesColorId[] = ["black", "brown", "tan", "white", "charcoal"];
const OUTERS: readonly ClothesColorId[] = ["navy", "charcoal", "olive", "tan", "brown", "black", "khaki", "burgundy"];
const NATURAL: readonly HairColorId[] = ["black", "dark brown", "dark brown", "brown", "light brown", "auburn", "blonde", "red"];
const TONES = Object.keys(SKIN_TONES) as SkinToneId[];

/** Every field a seed gives a base: what an author starts from, and what "Vary" draws. Height stays the look's own. */
export function seededLook(seed: number, base: CustomBase): CustomLook {
  const next = stream(seed), sex = CUSTOM_BASES[base];
  const face = Object.fromEntries(FACE_CONTROLS.map((c) => [c, clamp(normal(next) * .35, 1)])) as Record<FaceControl, number>;
  const identity = Array.from({ length: IDENTITY_COUNT }, () => clamp(normal(next) * .9, IDENTITY_LIMIT));
  const body = Object.fromEntries(BODY_CONTROLS.map((c) => [c, c === "height" ? 0 : clamp(normal(next) * .35, 1)])) as Record<BodyControl, number>;
  const tone = pick(next, TONES);
  const hairColor = HAIR_COLORS[pick(next, NATURAL)];
  const wear: Record<WearSlot, string> = {
    top: CLOTHES_COLORS[pick(next, TOPS)], bottom: CLOTHES_COLORS[pick(next, BOTTOMS)], shoes: CLOTHES_COLORS[pick(next, SHOES)],
    outer: CLOTHES_COLORS[pick(next, OUTERS)], hat: CLOTHES_COLORS[pick(next, OUTERS)],
  };
  const layers: WearLayer[] = [];
  if (next() < .35) layers.push("jacket");
  if (next() < .12) layers.push("hat");
  return { base, seed, face, identity, body, skin: SKIN_TONES[tone], shade: clamp(normal(next) * .25, 1), undertone: clamp(normal(next) * .3, 1),
    hairCut: pick(next, CUTS[sex]), hairColor, wear, layers };
}

// The hair cut an older pick of hair style names on a base, where the base carries one like it.
const CUT_OF_STYLE: Readonly<Partial<Record<NonNullable<Appearance["hair"]>, HairCut>>> = {
  bald: "bald", buzz: "short03", short: "short04", sidepart: "short03-side", bob: "bob02", ponytail: "ponytail01",
};
const colourOf = (id: string | undefined): string | undefined => (id && id in CLOTHES_COLORS ? CLOTHES_COLORS[id as ClothesColorId] : undefined);

/** The seed a person's look grows from: its own, else its id's. */
export const lookSeed = (person: Pick<Person, "id" | "appearance">): number => person.appearance?.seed ?? seedOf(person.id);

/** How a person wearing a custom base looks, or undefined when it wears none (or is under age, so keeps its look). */
export function customLook(person: Pick<Person, "id" | "character" | "appearance" | "age" | "householdRole">): CustomLook | undefined {
  if (!isCustomBase(person.character) || isMinor(person)) return undefined;
  const a = person.appearance ?? {}, look = seededLook(lookSeed(person), person.character);
  for (const c of FACE_CONTROLS) look.face[c] = a.face?.[c] ?? look.face[c];
  if (a.face?.identity) look.identity = [...a.face.identity];
  const reach = Math.hypot(...look.identity);
  if (reach > IDENTITY_REACH) look.identity = look.identity.map((v) => v * IDENTITY_REACH / reach);
  for (const c of BODY_CONTROLS) look.body[c] = a.body?.[c] ?? look.body[c];
  if (a.skin) look.skin = SKIN_TONES[a.skin];
  look.shade = a.complexion?.shade ?? look.shade;
  look.undertone = a.complexion?.undertone ?? look.undertone;
  const cut = a.hairCut ?? (a.hair ? CUT_OF_STYLE[a.hair] : undefined);
  if (cut && HAIR_CUTS.includes(cut)) look.hairCut = cut;
  if (a.hairColor) look.hairColor = HAIR_COLORS[a.hairColor];
  for (const slot of WEAR_SLOTS) look.wear[slot] = colourOf(a.wear?.[slot]) ?? look.wear[slot];
  if (a.wear?.layers) look.layers = [...a.wear.layers];
  return look;
}

/** A stable text key of a look, for caches. */
export const customLookKey = (look: CustomLook): string => JSON.stringify(look);

/** An appearance with one custom field set (a dotted path such as "face.jaw" or "wear.top"), or cleared with
 *  undefined; undefined once nothing is left. A value the field does not allow leaves the appearance as it was. */
export function withCustom(appearance: Appearance | undefined, path: string, value: number | string | string[] | undefined): Appearance | undefined {
  const next: Record<string, unknown> = structuredClone(appearance ?? {});
  const [group, field] = path.split(".");
  if (!group) return appearance;
  if (field === undefined) {
    if (value === undefined) delete next[group];
    else next[group] = value;
  } else {
    const inner = { ...(next[group] as Record<string, unknown> | undefined) };
    if (value === undefined) delete inner[field];
    else inner[field] = value;
    if (Object.keys(inner).length) next[group] = inner;
    else delete next[group];
  }
  if (!Object.keys(next).length) return undefined;
  const parsed = appearanceSchema.safeParse(next);
  return parsed.success ? parsed.data : appearance;
}
