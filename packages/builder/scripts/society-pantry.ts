import { madeAt } from "./society-food-age.ts";
import { itemText, type Item, initialPantryStaples, pantryStaple, pantryUnitsPerPackage, pantryStaples as staples, type PantryStaple as Staple } from "@noopolis/model";
import { hash } from "./society-bodies.ts";

/** Cooked food has no package. It waits on the stove or the table under this mark. */
export const MEAL_LOT = "meal";
const FOOD: Readonly<Record<string, string>> = { flour: "flatbread", eggs: "fried eggs", vegetables: "cooked vegetables", lentils: "cooked lentils", pasta: "cooked pasta" };
/** What one portion is called in a hand. A snack keeps the name of the food. */
export const mealLabel = (ingredient: string, action: string): string =>
  "plate of " + (action === "get snack" ? ingredient : FOOD[ingredient] ?? ingredient);
export const isPlate = (item: Pick<Item, "label" | "use">): boolean => item.use === "eat" && item.label.startsWith("plate of ");

export type { Staple };
export type PantryStock = Record<typeof initialPantryStaples[number], number> & Partial<Record<Staple, number>>;

type Entry = { label: string; count?: number; kind?: string; id?: string; delivery?: Item["delivery"] };
type Parcel = { taskId: string; item: Item };
type Lot = Parcel & { staple: Staple; units: number };
export interface PantryShelf {
  available(homeId: string): Parcel[];
  /** A serving already at the table, unavailable for anybody else. */
  release?: (task:string)=>void;
  served?: (task: string) => string | undefined;
  /** Whether an unclaimed portion is there for an action. Nothing when the action needs no food. */
  enough(homeId: string, action: string, portions: number): boolean | undefined;
  withdraw(homeId: string, agent: string, parcel: Parcel, count: number): Item | undefined;
}

interface Portion { id:string; label:string; madeSec:number; taskId:string }
interface Claim { homeId:string; ingredient:Staple|"prepared"; action:string; portions:number }
export interface HouseholdStock { claims?:[string,Claim][]; homeId:string; stock:PantryStock; lots:Lot[]; prepared:Portion[] }
const plateId = (home:string,label:string) => "meal-" + home + "-" + label.replace(/\W+/g, "-");

interface Options {
  seconds?: () => number;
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
  const ranked = initialPantryStaples.filter(item => item !== "tea").sort((a, b) => hash(key + "/rank/" + a) - hash(key + "/rank/" + b));
  const count = 1 + hash(key + "/count") % 2;
  for (const item of ranked.slice(0, count)) stock[item] = hash(key + "/low/" + item) % 2;
  return stock;
}

/** What each kitchen action takes. Any one of these is enough. */
const ingredients: Readonly<Record<string, readonly (Staple | "prepared")[]>> = {
  "make mate": ["yerba"], "make coffee": ["coffee"], "make tea": ["tea"],
  "pack lunch": ["bread", "fruit", "crackers", "yogurt"], "get snack": ["fruit", "bread", "milk", "crackers", "yogurt"], cook: ["vegetables", "lentils", "pasta", "eggs", "flour"],
  "heat food": ["vegetables", "lentils", "pasta"], eat: ["prepared", "bread", "fruit", "milk", "crackers", "yogurt"],
};
export const pantryNeeds = (action: string): readonly string[] => ingredients[action] ?? [];

export function createPantrySystem({ homes, seed, log, seconds }: Options) {
  const kitchens = new Map<string, PantryStock>();
  for (const home of homes) {
    const id = typeof home === "string" ? home : home.id;
    kitchens.set(id, initialStock(seed + "/" + id));
  }

  // A starting portion has no wrapper, label or recipient. Keep only whole
  // packages we saw arrive. Draw on loose portions first, then older packages.
  const lots = new Map<string, Lot[]>();
  function whole(homeId: string, held: boolean) {
    const budget = new Map<Staple, number>();
    return (lots.get(homeId) ?? []).map(lot => {
      const { staple, units, item } = lot;
      const left = budget.get(staple) ?? (held ? free(homeId, staple) : kitchens.get(homeId)?.[staple] ?? 0);
      budget.set(staple, Math.max(0, left - item.count * units));
      return { lot, count: Math.min(item.count, Math.floor(left / units)) };
    });
  }
  function opened(homeId: string) {
    for (const { lot, count } of whole(homeId, false)) lot.item.count = count;
    lots.set(homeId, (lots.get(homeId) ?? []).filter(l => l.item.count > 0));
  }
  /** Cooked food on the stove or the table, one entry for each dish. Portions somebody already sat down to are theirs. */
  function meals(homeId: string): Parcel[] {
    const ready = (prepared.get(homeId) ?? []).slice(held(homeId, "prepared")).map(p=>p.label);
    return [...new Set(ready)].map(label => ({ taskId: MEAL_LOT,
      item: { id: plateId(homeId,label), kind: "goods", label, use: "eat", count: ready.filter(l => l === label).length } }));
  }
  const packages = (homeId: string): Parcel[] => whole(homeId, true).flatMap(({ lot, count }) => count > 0
      ? [{ taskId: lot.taskId, item: { ...lot.item, count, ...(lot.item.delivery && { delivery: { ...lot.item.delivery } }) } }] : []);
  const shelf: PantryShelf = {
    release(task) { pending.delete(task); },
    served(task) {
      const meal = pending.get(task);
      if (meal?.action !== "eat") return;
      if (meal.ingredient !== "prepared") return mealLabel(meal.ingredient, "get snack");
      let index = 0;
      for (const [id, held] of pending) {
        if (id === task) break;
        if (held.homeId === meal.homeId && held.ingredient === "prepared") index += held.portions;
      }
      return prepared.get(meal.homeId)?.[index]?.label;
    },
    available: homeId => [...packages(homeId), ...meals(homeId)],
    enough: (homeId, action, portions) => ingredients[action]?.some(item => free(homeId, item) >= portions),
    withdraw(homeId, agent, parcel, count) {
      if (!Number.isSafeInteger(count) || count < 1) return;
      if (parcel.taskId === MEAL_LOT) {
        const plate = meals(homeId).find(m => m.item.label === parcel.item.label)?.item, ready = prepared.get(homeId);
        if (!plate || !ready || count > plate.count) return;
        let oldest=Infinity;
        for (let n = 0; n < count; n++) {
          const index=ready.findLastIndex(p=>p.label===plate.label);
          oldest=Math.min(oldest,ready.splice(index,1)[0]!.madeSec);
        }
        log?.("pantry-served", { homeId, agent, item: plate.label, removed: count, remaining: ready.length });
        return seconds ? madeAt({ ...plate, count },oldest) : { ...plate, count };
      }
      const stock = kitchens.get(homeId);
      const found = whole(homeId, true).find(({ lot }) => lot.taskId === parcel.taskId && lot.item.id === parcel.item.id
        && lot.item.label === parcel.item.label && lot.item.delivery?.agent === parcel.item.delivery?.agent);
      if (!stock || !found || count > found.count) return;
      const { taskId, item, staple, units } = found.lot;
      const removed = units * count;
      const remaining = (stock[staple] ?? 0) - removed;
      stock[staple] = remaining;
      item.count -= count;
      if (!item.count) lots.set(homeId, (lots.get(homeId) ?? []).filter(l => l !== found.lot));
      log?.("pantry-withdrawn", { homeId, agent, taskId, item: staple, sourceLabel: item.label, removed, remaining,
        ...(item.delivery && { forAgent: item.delivery.agent }) });
      return { ...item, count, ...(item.delivery && { delivery: { ...item.delivery } }) };
    },
  };

  function consume(homeId: string, itemOrAction: string) {
    const stock = kitchens.get(homeId);
    if (!stock) return false;
    const label = itemOrAction.toLowerCase().replaceAll("_", " ");
    if (/\bboil water\b/.test(label)) return false;
    const available = (...choices: Staple[]) => choices.find((item) => free(homeId, item) > 0);
    const item = pantryStaple(label) ?? (/\bsnack\b/.test(label) ? available("fruit", "bread", "crackers", "yogurt")
      : /\b(cook|cooking|heat food)\b/.test(label) ? available("vegetables", "lentils", "flour") : undefined);
    if (!item || free(homeId, item) <= 0) return false;
    stock[item] = (stock[item] ?? 0) - 1;
    opened(homeId);
    log?.("pantry-consumed", { homeId, item, remaining: stock[item] });
    return true;
  }

  // The task observer commits completed preparation or a serving someone started eating.
  const prepared = new Map<string, Portion[]>();
  const pending = new Map<string, Claim>();
  // A held portion is still in physical stock until settlement. Do not offer it twice.
  function held(homeId: string, item: Staple | "prepared") {
    let reserved = 0;
    for (const hold of pending.values()) if (hold.homeId === homeId && hold.ingredient === item) reserved += hold.portions;
    return reserved;
  }
  function free(homeId: string, item: Staple | "prepared") {
    return (item === "prepared" ? prepared.get(homeId)?.length ?? 0 : kitchens.get(homeId)?.[item] ?? 0) - held(homeId, item);
  }
  function reserve(homeId: string, action: string, taskId: string, portions = 1) {
    const choices = ingredients[action], stock = kitchens.get(homeId);
    if (!choices || !stock) return;
    if (pending.has(taskId)) return "That task already has a portion.";
    const ingredient = choices.find(item => free(homeId, item) >= portions);
    if (!ingredient) {
      const most = Math.max(...choices.map(item => free(homeId, item)));
      if (most > 0) return "There is not enough of one food for " + portions + " portions. The most is " + most + ".";
      const missing: string[] = [], busy: string[] = [];
      for (const item of choices) {
        const total = item === "prepared" ? prepared.get(homeId)?.length : stock[item];
        const list = total ? busy : missing;
        list.push(item === "prepared" ? "prepared food" : item);
      }
      const names = new Intl.ListFormat("en");
      return "No free portion." + (missing.length ? " Out of " + names.format(missing) + "." : "")
        + (busy.length ? " The last portions of " + names.format(busy) + " are in use." : "");
    }
    pending.set(taskId, { homeId, ingredient, action, portions });
  }
  function claim(homeId: string, action: string, taskId: string, portions?: number) {
    const problem = reserve(homeId, action, taskId, portions);
    if (problem) return problem;
    const held = pending.get(taskId);
    return held && { ingredient: held.ingredient };
  }
  function settle(taskId: string, completed: boolean, discarded=false) {
    const reservation = pending.get(taskId);
    if (!reservation) return;
    pending.delete(taskId);
    if (!completed) return;
    const { homeId, ingredient, action, portions } = reservation;
    if (ingredient === "prepared") {
      const ready = prepared.get(homeId) ?? [];
      ready.shift();
      log?.("pantry-consumed", { homeId, item: ingredient, remaining: ready.length, taskId });
    } else {
      const stock = kitchens.get(homeId);
      if (!stock) return;
      stock[ingredient] = (stock[ingredient] ?? 0) - portions;
      opened(homeId);
      const made = portions > 1 && { portions };
      log?.("pantry-consumed", { homeId, item: ingredient, remaining: stock[ingredient], taskId, ...made });
      if (discarded) return;
      if (action === "get snack" || action === "cook" || action === "heat food") {
        const ready = prepared.get(homeId) ?? [];
        const label=mealLabel(ingredient,action), id=plateId(homeId,label);
        ready.push(...Array<Portion>(portions).fill({label,id,taskId,madeSec:seconds?.() ?? 0}));
        prepared.set(homeId, ready);
        log?.("pantry-prepared", { homeId, item: ingredient, remaining: ready.length, taskId, ...made });
      }
    }
  }

  function restock(homeId: string, items: readonly (string | Entry)[], task?: { taskId: string; agent: string }) {
    const stock = kitchens.get(homeId);
    if (!stock) return;
    for (const entry of items) {
      const raw = typeof entry === "string" ? entry : entry.label;
      const packages = typeof entry === "string" ? 1 : entry.count ?? 1;
      const qty = packages * pantryUnitsPerPackage(raw);
      const item = pantryStaple(raw);
      if (!item || !Number.isSafeInteger(packages) || packages <= 0 || !Number.isSafeInteger((stock[item] ?? 0) + qty)) continue;
      stock[item] = (stock[item] ?? 0) + qty;
      if (task?.taskId && typeof entry !== "string" && entry.kind === "goods") {
        const stored: Item = { kind: "goods", count: packages, label: raw, id: entry.id ?? task.taskId + "-" + raw,
          ...(entry.delivery && { delivery: { ...entry.delivery } }) };
        const lot = { item: stored, taskId: task.taskId, staple: item, units: pantryUnitsPerPackage(raw) };
        lots.set(homeId, [lot, ...lots.get(homeId) ?? []]);
      }
      log?.("pantry-restocked", { homeId, item, added: qty, remaining: stock[item], ...(task && { ...task, sourceLabel: raw }) });
    }
  }

  function describe(homeId: string, room: string | undefined) {
    const stock = kitchens.get(homeId);
    if (room !== "kitchen" || !stock) return "";
    const empty = staples.filter((item) => stock[item] === 0);
    const low = staples.filter((item) => free(homeId, item) === 1);
    const busy = staples.filter((item) => (stock[item] ?? 0) > 0 && free(homeId, item) === 0);
    const needs = [];
    if (empty.length) needs.push("out of " + empty.join(", "));
    if (low.length) needs.push("low on " + low.join(", "));
    if (busy.length) needs.push("last portions in use for " + busy.join(", "));
    const ready = free(homeId, "prepared");
    if (ready) needs.push(ready + " prepared portion(s) ready to eat at the table");
    return needs.length ? "Kitchen pantry: " + needs.join(", ") + "." : "";
  }

  return {
    consume, restock, describe, reserve, claim, settle, shelf,
    households(): HouseholdStock[] {
      return [...kitchens].map(([homeId,amounts])=>{
        // An active diner carries their served portion across the cut. Only
        // the unserved balance belongs in the kitchen at scene opening.
        const stock={...amounts};
        for(const hold of pending.values()) if(hold.homeId===homeId && hold.action==="eat" && hold.ingredient!=="prepared")
          stock[hold.ingredient]=(stock[hold.ingredient] ?? 0)-hold.portions;
        // Food still being prepared belongs to a task. It stays in physical
        // stock and remains unavailable until that task completes or stops.
        const claims:[string,Claim][]=[];
        for(const [id,hold] of pending) if(hold.homeId===homeId && hold.action!=="eat")
          claims.push([id.replace(/^before\//,""),{...hold}]);
        return {homeId,stock,...(claims.length && {claims}),lots:structuredClone(lots.get(homeId) ?? []),
          prepared:(prepared.get(homeId) ?? []).slice(held(homeId,"prepared"))};
      });
    },
    restoreHousehold(row: HouseholdStock) {
      const {homeId,stock,lots:packages,prepared:food}=structuredClone(row);
      if(!kitchens.has(homeId)) throw Error("Unknown household in morning state.");
      kitchens.set(homeId,stock);
      lots.set(homeId,packages);
      opened(homeId);
      prepared.set(homeId,food);
      for(const [id,claim] of row.claims ?? []) {
        const key="before/"+id;
        if(claim.homeId!==homeId || pending.has(key) || !Number.isSafeInteger(claim.portions) || claim.portions<1
          || !ingredients[claim.action]?.includes(claim.ingredient) || free(homeId,claim.ingredient)<claim.portions)
          throw Error("Invalid morning ingredient claim.");
        pending.set(key,{...claim});
      }
    },
    contents(homeId: string) {
      const stock = kitchens.get(homeId);
      const intact = packages(homeId).map(p => itemText(p.item));
      const extra = intact.length ? " Whole packages you can take from the pantry: " + intact.join(", ") + "." : "";
      return stock ? "In the kitchen (available portions): " + staples.filter(item => stock[item] !== undefined).map(item => item + " " + free(homeId, item)).join(", ") + ", prepared " + free(homeId, "prepared") + "." + extra : "";
    },
    stockOf(homeId: string) {
      const stock = kitchens.get(homeId);
      return stock && { ...stock };
    },
  };
}
