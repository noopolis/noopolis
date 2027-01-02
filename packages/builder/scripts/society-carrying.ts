import { addItem, removeItem, packageLabel, type Item } from "@noopolis/model";
import type { AgentState } from "./society-world-types.ts";

const HANDS = 2, HOLDS = 10;
const POCKET = /\b(?:phone|keys?|cards?|pens?|pencils?|crayons?|scissors|tape|masks?|thermometer|oximeter|paracetamol|pills|cigarettes|lighter|glasses|tickets?|receipt|note|letter|list|wallet)$/iu;
const BAG = /\b(?:bag|tote|backpack|rucksack|basket|suitcase)$/iu;
const BOX = /\b(?:box|crate)$/iu;
const is = (item: Item, shape: RegExp) => item.kind === "tool" && item.count > 0 && shape.test(item.label);

/** One hand per loose object. Small things go into a pocket, and what somebody brought from the
 * start has its place there or in their own bag. A bag takes one hand and a box takes both.
 * Each carries up to ten things. An empty bag folds away. */
export function handsNeeded(items: readonly Item[], own?: ReadonlySet<string>): number {
  let boxes = 0, bags = 0, cups = 0, loose = 0;
  for (const item of items) {
    if (is(item, BOX)) boxes += item.count;
    else if (is(item, BAG)) bags += item.count;
    else if (item.kind === "money" || item.kind === "token" || own?.has(item.id) || POCKET.test(item.label)) continue;
    else if (item.use === "drink") cups += item.count;
    else loose += item.count;
  }
  let hands = boxes * 2 + cups;
  loose = Math.max(0, loose - boxes * HOLDS);
  for (; bags > 0 && loose > 1; bags--, hands++) loose = Math.max(0, loose - HOLDS);
  return hands + loose;
}

const probe: Item = { id: "", kind: "goods", label: "", count: 1 };
type Carrier = Pick<AgentState, "items" | "own">;
export const handsFull = (me: Carrier, item = probe) =>
  handsNeeded(addItem(me.items, item), me.own) > Math.max(HANDS, handsNeeded(me.items, me.own));

const full = (me: Carrier) => "Your hands are full: " + me.items.filter(i => handsNeeded([i], me.own) > 0 || is(i, BAG)).map(packageLabel).join(", ")
  + ". Put something down first, or carry things in a bag or box.";

/** Why this person cannot pick up one more thing, or nothing. */
export const noFreeHand = (me: Carrier, item: Item) => handsFull(me, item) ? full(me) : "";

/** Why this person cannot part with something, or nothing. A bag or box stays while it holds more
 * than two hands can. Holding an object out takes one hand, whatever else is carried. */
export function cannotGive(me: Carrier, item: Item, count: number, holdOut = false) {
  const rest = handsNeeded(removeItem(me.items, packageLabel(item), count).items, me.own) + (holdOut ? 1 : 0);
  if (rest <= Math.max(HANDS, handsNeeded(me.items, me.own))) return "";
  return is(item, BAG) || is(item, BOX) ? "You carry things in the " + item.label + ". Put some of them down first." : holdOut ? full(me) : "";
}

export const SHOPPING_BAG = { kind: "tool", label: "shopping bag" } as const;
