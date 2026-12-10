// How a Clothing outfit (docs/clothing.md) shows on a detailed figure: which shared garment part each worn garment
// draws as, slot by slot. Looks only. A skin's era outfit stays the base: a top or legs garment is worn instead of the
// era's, everything else over it. An umbrella opens only in the rain outdoors; anywhere else it is carried furled.
import type { Clothes } from "@noopolis/model";
import type { Posture } from "./city-mesh.ts";

export type WornHead = "hat" | "cap" | "hood" | "headscarf";
export type WornTop = "shirt" | "tunic" | "sweater";
export type WornLegs = "trousers" | "skirt" | "shorts";
export type WornFeet = "shoes" | "boots" | "sandals";
export type WornOuter = "coat" | "cloak" | "raincoat" | "jacket";
export type WornCarry = "bag" | "basket" | "scarf" | "umbrella-open" | "umbrella-furled";

/** The garment parts one figure wears. */
export interface WornLook {
  head?: WornHead;
  top?: WornTop;
  legs?: WornLegs;
  feet?: WornFeet;
  outer?: WornOuter;
  carry?: WornCarry;
}

const heads: readonly string[] = ["hat", "cap", "hood", "headscarf"];
const tops: readonly string[] = ["shirt", "tunic", "sweater"];
const legs: readonly string[] = ["trousers", "skirt", "shorts"];
const feet: readonly string[] = ["shoes", "boots", "sandals"];
const outers: readonly string[] = ["coat", "cloak", "raincoat", "jacket"];
const carried: readonly string[] = ["bag", "basket", "scarf"];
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

/** The shared parts a look draws, one name per worn garment, in slot order: the keys garment meshes are cached by. */
export const wornParts = (look: WornLook): string[] =>
  (["head", "top", "legs", "feet", "outer", "carry"] as const).flatMap((slot) => (look[slot] ? [slot + ":" + look[slot]] : []));

/** A look as one cache key; empty for no garment at all. */
export const wornKey = (look: WornLook | undefined): string => (look ? wornParts(look).join(",") : "");
