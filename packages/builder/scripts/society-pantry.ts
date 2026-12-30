import { hash } from "./society-bodies.ts";

const staples = ["bread", "milk", "flour", "pasta", "eggs", "yerba", "coffee", "vegetables", "lentils", "fruit"] as const;
export type Staple = typeof staples[number];
export type PantryStock = Record<Staple, number>;

interface Options {
  homes: Iterable<string | { id: string }>;
  seed: string;
  log?: (kind: string, fields: Record<string, unknown>) => void;
}

const labels: Record<Staple, RegExp> = {
  bread: /\b(bread|loaf|baguette|pan|crackers?|toast)\b/,
  milk: /\b(milk|leche|butter|yogurt)\b/,
  eggs: /\b(eggs?)\b/,
  flour: /\b(flour|harina)\b/,
  pasta: /\b(pasta|noodles|spaghetti)\b/,
  yerba: /\b(yerba|mate)\b/,
  coffee: /\b(coffee|cafe|espresso|tea)\b/,
  vegetables: /\b(vegetables?|verduras?|tomato(?:es| puree)?|potatoes|onions?|carrots?|oil)\b/,
  lentils: /\b(lentils?|lentejas?)\b/,
  fruit: /\b(fruits?|frutas?|apples?|oranges?|bananas?)\b/,
};

const normalize = (label: string) => label.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("_", " ");
const match = (label: string) => staples.find((item) => labels[item].test(label));

function initialStock(key: string): PantryStock {
  const portions = (item: Staple, range: number) => 2 + hash(key + "/" + item) % range;
  const stock: PantryStock = {
    pasta: portions("pasta", 5), eggs: portions("eggs", 6),
    bread: portions("bread", 6), milk: portions("milk", 4), flour: portions("flour", 6),
    yerba: portions("yerba", 14), coffee: portions("coffee", 12), vegetables: portions("vegetables", 5),
    lentils: portions("lentils", 6), fruit: portions("fruit", 5),
  };
  const ranked = [...staples].sort((a, b) => hash(key + "/rank/" + a) - hash(key + "/rank/" + b));
  const count = 1 + hash(key + "/count") % 2;
  for (const item of ranked.slice(0, count)) stock[item] = hash(key + "/low/" + item) % 2;
  return stock;
}

export function createPantrySystem({ homes, seed, log }: Options) {
  const kitchens = new Map<string, PantryStock>();
  for (const home of homes) {
    const id = typeof home === "string" ? home : home.id;
    kitchens.set(id, initialStock(seed + "/" + id));
  }

  function consume(homeId: string, itemOrAction: string) {
    const stock = kitchens.get(homeId);
    if (!stock) return false;
    const label = normalize(itemOrAction);
    if (/\bboil water\b/.test(label)) return false;
    const available = (...choices: Staple[]) => choices.find((item) => stock[item] > 0);
    const item = match(label) ?? (/\bsnack\b/.test(label) ? available("fruit", "bread")
      : /\b(cook|cooking|heat food)\b/.test(label) ? available("vegetables", "lentils", "flour") : undefined);
    if (!item || stock[item] <= 0) return false;
    stock[item] -= 1;
    log?.("pantry-consumed", { homeId, item, remaining: stock[item] });
    return true;
  }

  function restock(homeId: string, items: readonly (string | { label: string; count?: number })[]) {
    const stock = kitchens.get(homeId);
    if (!stock) return;
    for (const entry of items) {
      const raw = typeof entry === "string" ? entry : entry.label;
      const qty = typeof entry === "string" ? 1 : Math.max(1, entry.count ?? 1);
      const item = match(normalize(raw));
      if (!item) continue;
      stock[item] += qty;
      log?.("pantry-restocked", { homeId, item, added: qty, remaining: stock[item] });
    }
  }

  function describe(homeId: string, room: string | undefined) {
    const stock = kitchens.get(homeId);
    if (room !== "kitchen" || !stock) return "";
    const empty = staples.filter((item) => stock[item] === 0);
    const low = staples.filter((item) => stock[item] === 1);
    const needs = [];
    if (empty.length) needs.push("out of " + empty.join(", "));
    if (low.length) needs.push("low on " + low.join(", "));
    return needs.length ? "Kitchen pantry: " + needs.join(", ") + "." : "";
  }

  return {
    consume, restock, describe,
    contents(homeId: string) {
      const stock = kitchens.get(homeId);
      return stock ? "In the kitchen (portions): " + staples.map(item => item + " " + stock[item]).join(", ") + "." : "";
    },
    stockOf(homeId: string) {
      const stock = kitchens.get(homeId);
      return stock && { ...stock };
    },
  };
}
