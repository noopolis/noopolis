// How a Clothing outfit (docs/clothing.md) shows on a detailed figure: which shared garment part each worn garment
// draws as, slot by slot. Looks only. A skin's era outfit stays the base: a top or legs garment is worn instead of the
// era's, everything else over it. An umbrella opens only in the rain outdoors; anywhere else it is carried furled.
import type { Clothes, OutfitId } from "@noopolis/model";
import type { Posture } from "./city-mesh.ts";
import type { WindowOutfit } from "../../core/index.ts";

export type WornHead = "hat" | "cap" | "hood" | "headscarf";
export type WornTop = "shirt" | "tunic" | "sweater" | "bra";
export type WornLegs = "trousers" | "skirt" | "shorts" | "briefs";
export type WornFeet = "shoes" | "boots" | "sandals" | "stockings";
export type WornOuter = "coat" | "cloak" | "raincoat" | "jacket" | "robe";
export type WornCarry = "bag" | "basket" | "scarf" | "apron" | "umbrella-open" | "umbrella-furled";
/** A tray carried at the waist in the right hand, its cups full or empty. */
export type Tray = "full" | "empty";

/** The garment parts one figure wears. */
export interface WornLook {
  head?: WornHead;
  top?: WornTop;
  legs?: WornLegs;
  feet?: WornFeet;
  outer?: WornOuter;
  carry?: WornCarry;
  // What the moment adds: a tray carried, and coat and bag put by indoors, on the chair once seated, else on a hook.
  tray?: Tray;
  settled?: "chair" | "hook" | "bed";
  // A window figure's lingerie in its own colours (live-presentation.ts).
  outfit?: WindowOutfit;
  // A period skin's Roman outfit on a human body (look-person-period.ts).
  period?: OutfitId;
}

const heads: readonly string[] = ["hat", "cap", "hood", "headscarf"];
const tops: readonly string[] = ["shirt", "tunic", "sweater", "bra"];
const legs: readonly string[] = ["trousers", "skirt", "shorts", "briefs"];
const feet: readonly string[] = ["shoes", "boots", "sandals", "stockings"];
const outers: readonly string[] = ["coat", "cloak", "raincoat", "jacket", "robe"];
const carried: readonly string[] = ["bag", "basket", "scarf", "apron"];
const one = <T extends string>(list: readonly string[], id: string | undefined): T | undefined =>
  (id && list.includes(id) ? (id as T) : undefined);

/** The rain (0 to 1, as a live frame's weather gives it) from which an umbrella is up: the frame's light rain. */
export const umbrellaRain = .05;

/** Whether an umbrella is up: only in the rain, only outdoors. */
export const umbrellaUp = (rain: number, outdoors: boolean): boolean => outdoors && rain >= umbrellaRain;

/** The garment parts of an outfit on a figure in a posture, outdoors or not, in rain from 0 to 1. A seated or sleeping
 * figure puts its umbrella away; asleep it wears nothing over its blanket. */
export function wornLook(clothes: Clothes, posture: Posture, outdoors: boolean, rain: number): WornLook {
  if (posture === "sleeping") return {};
  const look: WornLook = {}, put = <K extends keyof WornLook>(key: K, value: WornLook[K] | undefined): void => {
    if (value) look[key] = value;
  };
  put("head", one<WornHead>(heads, clothes.head));
  put("top", one<WornTop>(tops, clothes.top));
  put("legs", one<WornLegs>(legs, clothes.legs));
  put("feet", one<WornFeet>(feet, clothes.feet));
  put("outer", one<WornOuter>(outers, clothes.outerwear));
  const accessory = clothes.accessory;
  if (accessory === "umbrella") {
    if (posture === "standing" || posture === "working") put("carry", umbrellaUp(rain, outdoors) ? "umbrella-open" : "umbrella-furled");
  } else put("carry", one<WornCarry>(carried, accessory));
  return look;
}

// The moment look of most bodies: out of doors with empty hands. Shared, so never change it.
const NOTHING_WORN: WornLook = Object.freeze({});

/** What a body's moment adds to its look, whatever it wears: a tray it carries while standing or walking, and inside a
 * place its coat and bag put by, on its chair while it sits, else on a hook by the door, taken up again when it leaves. */
export function momentLook(tray: Tray | undefined, indoors: boolean, posture: Posture): WornLook {
  if (!tray && !indoors) return NOTHING_WORN;
  return { ...(tray && (posture === "standing" || posture === "working") && { tray }), ...(indoors && { settled: posture === "seated" ? "chair" as const : "hook" as const }) };
}

const wornSlots = ["head", "top", "legs", "feet", "outer", "carry", "tray", "settled", "period"] as const;

/** Add a skin's period outfit to a WornLook without mutating shared objects. */
export const withPeriodLook = (base: WornLook | undefined, period: OutfitId | undefined): WornLook | undefined =>
  !period ? base : base && base !== NOTHING_WORN ? { ...base, period } : { period };

/** The shared parts a look draws, one name per worn garment, in slot order: the keys garment meshes are cached by. */
export const wornParts = (look: WornLook): string[] =>
  wornSlots.flatMap((slot) => (look[slot] ? [slot + ":" + look[slot]] : []));

/** A look as one cache key, wornParts joined; empty for no garment at all, as most bodies wear each frame. */
export function wornKey(look: WornLook | undefined): string {
  let key = "";
  if (look) for (const slot of wornSlots) {
    const part = look[slot];
    if (part) key += (key ? "," : "") + slot + ":" + part;
  }
  return key;
}
