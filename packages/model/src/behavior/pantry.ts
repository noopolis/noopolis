export const pantryStaples = ["bread", "milk", "flour", "pasta", "eggs", "yerba", "coffee", "tea", "vegetables", "lentils", "fruit"] as const;
export type PantryStaple = typeof pantryStaples[number];

const labels: Record<PantryStaple, RegExp> = {
  bread: /\b(bread|loaf|baguette|pan|crackers?|toast)\b/,
  milk: /\b(milk|leche|butter|yogurt)\b/,
  eggs: /\b(eggs?)\b/,
  flour: /\b(flour|harina)\b/,
  pasta: /\b(pasta|noodles|spaghetti)\b/,
  yerba: /\b(yerba|mate)\b/,
  coffee: /\b(coffee|cafe|espresso)\b/,
  tea: /\btea\b/,
  vegetables: /\b(vegetables?|verduras?|tomato(?:es| puree)?|potatoes|onions?|carrots?|oil)\b/,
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
