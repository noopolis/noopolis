// Items (TOOLS_DESIGN.md section 5): small records an agent holds. Money is cash with a count; a tool item carries
// bundles, so a phone is network-access you carry. Paying is handing cash.
import type { Item, ItemKind, NetworkRecipe } from "./bundle-schema.ts";
import { placeSetup, type ItemSpec, type NeedSpec } from "./place-setup.ts";

export const CASH = "cash";

/** The starting items the editor offers, each a fresh copy. */
export const itemPresets: Record<string, () => Omit<Item, "id">> = {
  cash: () => ({ kind: "money", label: CASH, count: 10 }),
  phone: () => ({ kind: "tool", label: "phone", count: 1, bundles: [{ bundle: "network-access", params: { networks: ["internet"] } }] }),
  laptop: () => ({ kind: "tool", label: "laptop", count: 1, bundles: [{ bundle: "network-access", params: { networks: ["internet"] } }] }),
  ticket: () => ({ kind: "token", label: "ticket", count: 1 }),
  key: () => ({ kind: "token", label: "key", count: 1 }),
  newspaper: () => ({ kind: "goods", label: "newspaper", count: 1 }),
};

const norm = (text: string): string => text.trim().toLowerCase().replace(/^@/, "").replace(/\s+/g, " ");

/** Label to name an individual package when two purchases are otherwise identical. */
export const packageLabel = (item: Pick<Item, "label" | "delivery">): string =>
  item.delivery ? item.label + " (for " + item.delivery.name + ")" : item.label;

/** How an item reads in a list: "cash 12", "phone", "flat white x2". */
export const itemText = (item: Pick<Item, "kind" | "label" | "count" | "delivery">): string =>
  item.kind === "money" ? item.label + " " + item.count : item.count > 1 ? packageLabel(item) + " x" + item.count : packageLabel(item);

/** "cash 4" or "2 flat white" or "flat white": a label and how many, for hand and take. */
export function readItemRef(text: string): { label: string; count: number } {
  const t = norm(text);
  // Multi-zero product grades are labels. Splitting "000 flour" as
  // zero packages of generic flour can select a different grade.
  const after = /^(.*?)\s+x?(\d+)$/.exec(t);
  if (after?.[1] && !/\s0{2,}$/u.test(t)) return { label: after[1], count: Number(after[2]) };
  const before = /^(\d+)\s+(.*)$/.exec(t);
  if (before?.[2] && !/^0{2,}\s/u.test(t)) return { label: before[2], count: Number(before[1]) };
  return { label: t, count: 1 };
}

/** The held item a reference names: by label, plural or not. */
export const findItem = (items: readonly Item[], label: string): Item | undefined => {
  const want = norm(label);
  const exact = items.find(item => norm(packageLabel(item)) === want);
  if (exact) return exact;
  const plain = items.filter(item => norm(item.label) === want || norm(item.label) + "s" === want || norm(item.label) === want + "s");
  return plain.find(item => !item.delivery) ?? (plain.length === 1 ? plain[0] : undefined);
};

/** Whether the items cover every need. */
export const hasNeeds = (items: readonly Item[], needs: readonly NeedSpec[]): boolean =>
  needs.every((need) => (findItem(items, need.label)?.count ?? 0) >= need.count);

/** `items` without `count` of the named item; the item goes when none is left. Throws when short. */
export function removeItem(items: readonly Item[], label: string, count: number): { items: Item[]; taken: Item } {
  const found = findItem(items, label);
  if (!found || found.count < count) throw Error("You do not hold " + (count > 1 || found?.kind === "money" ? label + " " + count : label) + ".");
  const rest = items.flatMap((item) => (item !== found ? [item] : found.count > count ? [{ ...found, count: found.count - count }] : []));
  return { items: rest, taken: { ...found, count } };
}

/** `items` with `item` added: money and goods of one label stack, tools stay separate. */
export function addItem(items: readonly Item[], item: Item): Item[] {
  const same = item.kind !== "tool" ? items.find((held) => held.kind === item.kind && held.delivery?.agent === item.delivery?.agent && norm(held.label) === norm(item.label)) : undefined;
  return same ? items.map((held) => (held === same ? { ...held, count: held.count + item.count } : held)) : [...items, item];
}

/** A new item from what an action gives. */
export const madeItem = (spec: ItemSpec, id: string): Item => ({ id, kind: spec.kind, label: spec.label, count: 1, ...(spec.use && { use: spec.use }) });

/** The networks the items reach anywhere, each with the item that reaches it. */
export function carriedNetworks(items: readonly Item[]): { recipe: NetworkRecipe; item: string }[] {
  return items.flatMap((item) => (item.bundles?.length ? placeSetup(item.bundles).networks.map((recipe) => ({ recipe, item: item.label })) : []));
}

/** Whether any held item reaches a network anywhere (a phone or a laptop). */
export const carriesPhone = (items: readonly Item[]): boolean => items.some((item) => item.kind === "tool" && /phone/i.test(item.label));

export const ITEM_KIND_NAMES: Record<ItemKind, string> = { goods: "Goods", money: "Money", token: "Token", tool: "Tool" };
