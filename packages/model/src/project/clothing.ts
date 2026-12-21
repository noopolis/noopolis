// Clothing: what each resident wears, as one world package. A garment sits in one body slot and carries warmth and
// rain protection; a person wears at most one garment per slot. Residents get an outfit from the population (a
// seeded pick among outfit presets), and an author may set a preset or every slot by hand. Era-neutral garments
// serve modern and historical cities; the era only changes the population mix.
import { z } from "zod";

export const clothingSlots = ["head", "top", "legs", "feet", "outerwear", "accessory"] as const;
export type ClothingSlot = (typeof clothingSlots)[number];
export const clothingSlotNames: Readonly<Record<ClothingSlot, string>> = {
  head: "Head", top: "Top", legs: "Legs", feet: "Feet", outerwear: "Outerwear", accessory: "Accessory",
};

export interface Garment {
  /** Lowercase, the word the wake and the wardrobe use: "coat". */
  id: string;
  name: string;
  slot: ClothingSlot;
  /** Degrees Celsius it adds to how warm its wearer feels. */
  warmth: number;
  /** Rain bands it keeps off (0 to 2): an umbrella keeps drizzle and rain off. */
  rain: number;
  /** An icon name from the design system. */
  icon: string;
}

const garment = (id: string, slot: ClothingSlot, warmth: number, rain: number, icon: string): Garment =>
  ({ id, name: id[0]!.toUpperCase() + id.slice(1), slot, warmth, rain, icon });

export const garments: readonly Garment[] = [
  garment("hat", "head", 2, 1, "hat"), garment("cap", "head", 1, 0, "hat"), garment("hood", "head", 2, 1, "hat"),
  garment("headscarf", "head", 1, 0, "scarf"),
  garment("shirt", "top", 1, 0, "shirt"), garment("tunic", "top", 2, 0, "shirt"), garment("sweater", "top", 4, 0, "shirt"),
  // Underwear: an opaque bra and briefs, worn as a top and on the legs (the people in a red-light window).
  garment("bra", "top", 0, 0, "shirt"),
  garment("trousers", "legs", 2, 0, "trousers"), garment("skirt", "legs", 1, 0, "trousers"), garment("shorts", "legs", 0, 0, "trousers"),
  garment("briefs", "legs", 0, 0, "trousers"),
  garment("shoes", "feet", 1, 0, "boot"), garment("boots", "feet", 2, 1, "boot"), garment("sandals", "feet", 0, 0, "boot"),
  garment("stockings", "feet", 1, 0, "boot"),
  garment("coat", "outerwear", 8, 1, "coat"), garment("cloak", "outerwear", 6, 1, "coat"), garment("raincoat", "outerwear", 3, 2, "coat"),
  garment("jacket", "outerwear", 4, 0, "coat"), garment("robe", "outerwear", 3, 0, "coat"),
  garment("umbrella", "accessory", 0, 2, "umbrella"), garment("bag", "accessory", 0, 0, "bag"), garment("scarf", "accessory", 2, 0, "scarf"),
  garment("basket", "accessory", 0, 0, "bag"), garment("apron", "accessory", 0, 0, "shirt"),
];
const byId = new Map(garments.map((entry) => [entry.id, entry]));
export const garmentById = (id: string | undefined): Garment | undefined => (id ? byId.get(id.trim().toLowerCase()) : undefined);
export const slotGarments = (slot: ClothingSlot): Garment[] => garments.filter((entry) => entry.slot === slot);

/** What a person wears: one garment id per slot, an empty slot left out. */
export type Clothes = Partial<Record<ClothingSlot, string>>;

const slotEnum = z.enum(clothingSlots);
export const clothesSchema = z.partialRecord(slotEnum, z.string().min(1));

export interface ClothesPreset { id: string; name: string; description: string; clothes: Clothes }
export const clothesPresets: readonly ClothesPreset[] = [
  { id: "everyday", name: "Everyday", description: "Shirt, trousers, shoes and a bag.", clothes: { top: "shirt", legs: "trousers", feet: "shoes", accessory: "bag" } },
  { id: "smart", name: "Smart", description: "Shirt and trousers under a jacket.", clothes: { top: "shirt", legs: "trousers", feet: "shoes", outerwear: "jacket" } },
  { id: "warm", name: "Wrapped up", description: "Sweater, coat, hat and boots.", clothes: { head: "hat", top: "sweater", legs: "trousers", feet: "boots", outerwear: "coat" } },
  { id: "light", name: "Light", description: "Shirt, shorts and sandals.", clothes: { top: "shirt", legs: "shorts", feet: "sandals" } },
  { id: "skirt", name: "Skirt and scarf", description: "Shirt, skirt, shoes and a scarf.", clothes: { top: "shirt", legs: "skirt", feet: "shoes", accessory: "scarf" } },
  { id: "tunic", name: "Tunic", description: "Tunic, sandals and a basket.", clothes: { top: "tunic", feet: "sandals", accessory: "basket" } },
  { id: "cloaked", name: "Cloak and hood", description: "Tunic and trousers under a hooded cloak.", clothes: { head: "hood", top: "tunic", legs: "trousers", feet: "boots", outerwear: "cloak" } },
];
export const clothesPreset = (id: string | undefined): ClothesPreset | undefined => clothesPresets.find((entry) => entry.id === id);

export const clothingEras = ["modern", "historical"] as const;
export type ClothingEra = (typeof clothingEras)[number];
/** The population mix of each era: outfit preset shares adding to 1. */
export const clothingPopulations: Readonly<Record<ClothingEra, Readonly<Record<string, number>>>> = {
  modern: { everyday: 0.35, smart: 0.2, warm: 0.2, light: 0.1, skirt: 0.15 },
  historical: { tunic: 0.6, cloaked: 0.4 },
};

/** The package's settings: the era its population dresses in, and the dress rule's thresholds. */
export const clothingSchema = z.strictObject({
  era: z.enum(clothingEras).optional(),
  // Residents put a coat on below this air temperature (degrees Celsius).
  coatBelowC: z.number().min(-20).max(30).optional(),
  // And an umbrella from this rain band: 1 drizzle, 2 rain, 3 pouring.
  umbrellaFrom: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
});
export type ClothingSettings = z.infer<typeof clothingSchema>;

/** A person's own clothes: a preset, or every slot by hand (`worn`, an empty slot left out). */
export const personClothesSchema = z.strictObject({ preset: z.string().min(1).optional(), worn: clothesSchema.optional() });
export type PersonClothes = z.infer<typeof personClothesSchema>;

export const clothingPackage = {
  id: "clothing", name: "Clothing",
  description: "Residents wear an outfit in body slots. With weather, a coat keeps them warm and an umbrella dry, and they change at home.",
  icon: "shirt",
} as const;

type ClothingProject = { id: string; liveSession?: { clothing?: unknown } | undefined };

/** The project's clothing settings, checked; undefined while the package is not installed. */
export function readClothing(project: ClothingProject | null | undefined): ClothingSettings | undefined {
  const input = project?.liveSession?.clothing;
  if (input === undefined) return undefined;
  const parsed = clothingSchema.safeParse(input);
  if (!parsed.success) throw Error("Clothing settings need an era, a coat temperature and an umbrella band.");
  return parsed.data;
}
export const clothingInstalled = (project: ClothingProject | null | undefined): boolean => readClothing(project) !== undefined;

/** Garments that fit their slots only; unknown garments and misplaced ones are dropped. */
export function checkedClothes(input: Clothes): Clothes {
  const out: Clothes = {};
  for (const slot of clothingSlots) {
    const found = garmentById(input[slot]);
    if (found?.slot === slot) out[slot] = found.id;
  }
  return out;
}

/** `clothes` with `id` put on in its slot, replacing what was there. Throws for an unknown garment. */
export function wearGarment(clothes: Clothes, id: string): Clothes {
  const found = garmentById(id);
  if (!found) throw Error("There is no garment called " + id + ".");
  return { ...clothes, [found.slot]: found.id };
}

/** `clothes` without `id`; unchanged when it is not worn. */
export function takeOffGarment(clothes: Clothes, id: string): Clothes {
  const found = garmentById(id);
  if (!found || clothes[found.slot] !== found.id) return clothes;
  const out = { ...clothes };
  delete out[found.slot];
  return out;
}

// FNV-1a, then a Murmur finalizer so ids that differ in one character land far apart.
function hashText(text: string, initial = 2166136261): number {
  let h = initial;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h;
}

function drawFromHash(h: number): number {
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** A draw in [0, 1) from the seed and a key: the same seed and key always draw the same. */
export const seededDraw = (seed: string, key: string): number => drawFromHash(hashText(seed + ":" + key));

/** Draw several keys for one member without hashing the same seed and member ID for every key. */
export function memberDraws(seed: string, id: string): (key: string) => number {
  const prefix = hashText(seed + ":" + id + ":");
  return key => drawFromHash(hashText(key, prefix));
}

/** The outfit preset the population gives a person: a seeded draw against the era's shares, stable when people are
 * added or removed. */
export function populationPreset(seed: string, personId: string, era: ClothingEra = "modern"): ClothesPreset {
  const shares = Object.entries(clothingPopulations[era]);
  let left = seededDraw(seed, "clothes:" + personId);
  for (const [id, share] of shares) {
    left -= share;
    if (left < 0) return clothesPreset(id) ?? clothesPresets[0]!;
  }
  return clothesPreset(shares.at(-1)?.[0]) ?? clothesPresets[0]!;
}

export type ClothesSource = { kind: "custom" } | { kind: "preset"; preset: ClothesPreset } | { kind: "population"; preset: ClothesPreset };

/** Where a person's outfit comes from: set by hand, a chosen preset, or the population. */
export function clothesSource(project: ClothingProject, person: { id: string; clothes?: PersonClothes | undefined }): ClothesSource {
  if (person.clothes?.worn) return { kind: "custom" };
  const chosen = clothesPreset(person.clothes?.preset);
  if (chosen) return { kind: "preset", preset: chosen };
  return { kind: "population", preset: populationPreset(project.id, person.id, readClothing(project)?.era) };
}

/** What a person wears when a run starts. */
export function clothesOf(project: ClothingProject, person: { id: string; clothes?: PersonClothes | undefined }): Clothes {
  const source = clothesSource(project, person);
  return checkedClothes(source.kind === "custom" ? person.clothes?.worn ?? {} : source.preset.clothes);
}

/** The garments worn, in slot order. */
export const wornGarments = (clothes: Clothes): Garment[] =>
  clothingSlots.flatMap((slot) => { const found = garmentById(clothes[slot]); return found ? [found] : []; });

/** How the wake names what an agent wears: "a sweater, trousers, boots and a coat". */
export function wornText(clothes: Clothes): string {
  const words = wornGarments(clothes).map((entry) => (/s$/.test(entry.id) ? entry.id : (/^[aeiou]/.test(entry.id) ? "an " : "a ") + entry.id));
  return words.length > 1 ? words.slice(0, -1).join(", ") + " and " + words.at(-1) : words[0] ?? "";
}
