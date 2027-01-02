import type { Item } from "@noopolis/model";

export const readyToEat = (item:Item) => item.kind==="goods" && !item.delivery && /\b(bread|yogurt|apples|crackers)\b/i.test(item.label);

// Follow object spreads during handovers without changing the public item format.
// A counted stack retains the age of its first serving.
const made = Symbol("madeSec");
export function madeAt(item: Item, seconds: number): Item {
  return Object.assign(item, { [made]: seconds });
}
export function madeTime(item: Item & { [made]?: number }) { return item[made]; }
