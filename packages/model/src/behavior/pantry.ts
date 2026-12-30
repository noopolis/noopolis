export const initialPantryStaples = ["bread", "milk", "flour", "pasta", "eggs", "yerba", "coffee", "tea", "vegetables", "lentils", "fruit"] as const;
// These appear only once someone actually brings them home. Check specific products before broad categories.
export const pantryStaples = ["butter", "yogurt", "oil", "crackers", "tomato puree", ...initialPantryStaples] as const;
export type PantryStaple = typeof pantryStaples[number];

const labels: Record<PantryStaple, RegExp> = {
  butter: /\bbutter\b/,
  yogurt: /\byogh?urt\b/,
  crackers: /\bcrackers?\b/,
  oil: /^(?:oil|aceite)$|\b(?:sunflower|olive|vegetable|cooking|canola) oil\b/,
  "tomato puree": /\btomato puree\b/,
  bread: /\b(bread|loaf|baguette|pan|toast)\b/,
  milk: /\b(milk|leche)\b/,
  eggs: /\b(eggs?)\b/,
  flour: /\b(flour|harina)\b/,
  pasta: /\b(pasta|noodles|spaghetti)\b/,
  yerba: /\b(yerba|mate)\b/,
  coffee: /\b(coffee|cafe|espresso)\b/,
  tea: /\btea\b/,
  vegetables: /\b(vegetables?|verduras?|tomato(?:es)?|potatoes|onions?|carrots?)\b/,
  lentils: /\b(lentils?|lentejas?)\b/,
  fruit: /\b(fruits?|frutas?|apples?|oranges?|bananas?)\b/,
};

const normalize = (label: string) => label.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("_", " ");
/** Project a retail label to a household staple. Keep the source label for receipts. */
export const pantryStaple = (label: string): PantryStaple | undefined => {
  const text = normalize(label);
  return pantryStaples.find(item => labels[item].test(text));
};

/** The local shops sell whole packages. A packaged egg count becomes that
 * many eggs only on unpacking. Weight alone says nothing about servings. */
export function pantryUnitsPerPackage(label: string): number {
  const text = normalize(label).trim().replace(/[-‐‑–\s]+/gu, " ");
  if (/^half (?:a )?dozen eggs$/u.test(text)) return 6;
  if (/^(?:a |one |1 )?dozen eggs$/u.test(text)) return 12;
  const match = /^([1-9]\d?) eggs$/u.exec(text);
  return match ? Number(match[1]) : 1;
}
