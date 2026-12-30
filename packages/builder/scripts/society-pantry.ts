import { pantryStaple, pantryStaples as staples, type PantryStaple as Staple } from "@noopolis/model";
import { hash } from "./society-bodies.ts";

export type { Staple };
export type PantryStock = Record<Staple, number>;

interface Options {
  homes: Iterable<string | { id: string }>;
  seed: string;
  log?: (kind: string, fields: Record<string, unknown>) => void;
}

function initialStock(key: string): PantryStock {
  const portions = (item: Staple, range: number) => 2 + hash(key + "/" + item) % range;
  const stock: PantryStock = {
    pasta: portions("pasta", 5), eggs: portions("eggs", 6),
    bread: portions("bread", 6), milk: portions("milk", 4), flour: portions("flour", 6),
    yerba: portions("yerba", 14), coffee: portions("coffee", 12), tea: portions("tea", 12), vegetables: portions("vegetables", 5),
    lentils: portions("lentils", 6), fruit: portions("fruit", 5),
  };
  const ranked = staples.filter(item => item !== "tea").sort((a, b) => hash(key + "/rank/" + a) - hash(key + "/rank/" + b));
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
    const label = itemOrAction.toLowerCase().replaceAll("_", " ");
    if (/\bboil water\b/.test(label)) return false;
    const available = (...choices: Staple[]) => choices.find((item) => stock[item] > 0);
    const item = pantryStaple(label) ?? (/\bsnack\b/.test(label) ? available("fruit", "bread")
      : /\b(cook|cooking|heat food)\b/.test(label) ? available("vegetables", "lentils", "flour") : undefined);
    if (!item || stock[item] <= 0) return false;
    stock[item] -= 1;
    log?.("pantry-consumed", { homeId, item, remaining: stock[item] });
    return true;
  }

  // The cook reserves a portion. Only a completed task consumes it, and an interruption releases it.
  const prepared = new Map<string, number>();
  const pending = new Map<string, { homeId: string; ingredient: Staple | "prepared"; action: string }>();
  const ingredients: Record<string, readonly (Staple | "prepared")[]> = {
    "make mate": ["yerba"], "make coffee": ["coffee"], "make tea": ["tea"],
    "get snack": ["fruit", "bread", "milk"], cook: ["vegetables", "lentils", "pasta", "eggs", "flour"],
    "heat food": ["vegetables", "lentils", "pasta"], eat: ["prepared", "bread", "fruit", "milk"],
  };
  function reserve(homeId: string, action: string, taskId: string) {
    const choices = ingredients[action], stock = kitchens.get(homeId);
    if (!choices || !stock) return;
    const held = [...pending.values()].filter(r => r.homeId === homeId);
    const ingredient = choices.find(item => {
      const portions = item === "prepared" ? prepared.get(homeId) ?? 0 : stock[item];
      return portions > held.filter(r => r.ingredient === item).length;
    });
    if (!ingredient) return "No free portion for that. Check the fridge first.";
    pending.set(taskId, { homeId, ingredient, action });
  }
  function settle(taskId: string, completed: boolean) {
    const reservation = pending.get(taskId);
    if (!reservation) return;
    pending.delete(taskId);
    if (!completed) return;
    const { homeId, ingredient, action } = reservation;
    if (ingredient === "prepared") {
      const remaining = (prepared.get(homeId) ?? 0) - 1;
      prepared.set(homeId, remaining);
      log?.("pantry-consumed", { homeId, item: ingredient, remaining, taskId });
    } else {
      const stock = kitchens.get(homeId);
      if (!stock) return;
      stock[ingredient]--;
      log?.("pantry-consumed", { homeId, item: ingredient, remaining: stock[ingredient], taskId });
      if (action === "get snack" || action === "cook" || action === "heat food") {
        prepared.set(homeId, (prepared.get(homeId) ?? 0) + 1);
        log?.("pantry-prepared", { homeId, item: ingredient, remaining: prepared.get(homeId), taskId });
      }
    }
  }

  function restock(homeId: string, items: readonly (string | { label: string; count?: number })[], task?: { taskId: string; agent: string }) {
    const stock = kitchens.get(homeId);
    if (!stock) return;
    for (const entry of items) {
      const raw = typeof entry === "string" ? entry : entry.label;
      const qty = typeof entry === "string" ? 1 : Math.max(1, entry.count ?? 1);
      const item = pantryStaple(raw);
      if (!item) continue;
      stock[item] += qty;
      log?.("pantry-restocked", { homeId, item, added: qty, remaining: stock[item], ...(task && { ...task, sourceLabel: raw }) });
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
    const ready = prepared.get(homeId);
    if (ready) needs.push(ready + " prepared portion(s) ready to eat at the table");
    return needs.length ? "Kitchen pantry: " + needs.join(", ") + "." : "";
  }

  return {
    consume, restock, describe, reserve, settle,
    contents(homeId: string) {
      const stock = kitchens.get(homeId);
      return stock ? "In the kitchen (portions): " + staples.map(item => item + " " + stock[item]).join(", ") + ", prepared " + (prepared.get(homeId) ?? 0) + "." : "";
    },
    stockOf(homeId: string) {
      const stock = kitchens.get(homeId);
      return stock && { ...stock };
    },
  };
}
