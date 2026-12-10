// Live edits and loadouts (docs/clothing.md, docs/banking.md): what an agent holds, wears and carries in cards, as
// the editor starts it and as an operator changes it while a run plays. A package's part shows and applies only while
// that package is installed; the data stays on the agent either way. Each operator edit lands in the world record with
// the holding it leaves, so a replay reads it back at the same tick and never recomputes it.
// Known practice: *event sourcing with snapshots*, the record keeps each change and the state it led to.
import { clothingPackage, garmentById, takeOffGarment, wearGarment, type Clothes, type ClothingSlot } from "../project/clothing.ts";
import type { Item } from "./bundle-schema.ts";
import type { Account } from "./bank.ts";
import { bankingPackage } from "./banking.ts";
import { itemPresets } from "./items.ts";
import { packageContents } from "./package-items.ts";

/** What an agent holds now: its items, what it wears while Clothing is installed and its account while Banking is. */
export interface Holding { items: Item[]; clothes?: Clothes | undefined; account?: Account | undefined }

/** One change an operator makes to a running agent. Items are named by their id. */
export type LiveEdit =
  | { op: "add"; item: Item }
  | { op: "remove"; item: string }
  | { op: "count"; item: string; count: number }
  | { op: "wear"; garment: string }
  | { op: "take-off"; slot: ClothingSlot }
  | { op: "card"; card: string; on: boolean };

/** The world record entry of an operator edit: the change and the holding it leaves. */
export interface EditEntry { kind: "edit"; by: "operator"; agent: string; edit: LiveEdit; holding: Holding }
/** The world record entry of a holding the run changed by itself (use, hand, take, a bank move, a change of clothes). */
export interface HoldingEntry { kind: "holding"; agent: string; holding: Holding }

/** The package that provides an item, by its label; undefined for a base item. */
export function itemPackage(label: string): string | undefined {
  const key = label.trim().toLowerCase();
  return packageContents.find((entry) => Object.keys(entry.items).some((name) => name.toLowerCase() === key))?.id;
}

/** The items a city shows and runs: base items, and a package's only while it is installed. The rest stay on the agent. */
export const supportedItems = (items: readonly Item[], packages: readonly string[]): Item[] =>
  items.filter((item) => { const from = itemPackage(item.label); return !from || packages.includes(from); });

const held = (items: readonly Item[], id: string): Item => {
  const found = items.find((item) => item.id === id);
  if (!found) throw Error("The agent no longer holds that item.");
  return found;
};
const named = [bankingPackage, clothingPackage];
const needs = (packages: readonly string[], id: string): void => {
  if (!packages.includes(id)) throw Error((named.find((pack) => pack.id === id)?.name ?? id) + " is not installed in this city.");
};

/** `holding` after one operator edit. Throws, with what went wrong, on an edit the city does not support. */
export function applyLiveEdit(holding: Holding, edit: LiveEdit, packages: readonly string[]): Holding {
  const { items } = holding;
  switch (edit.op) {
    case "add": {
      const from = itemPackage(edit.item.label);
      if (from) needs(packages, from);
      else if (!Object.hasOwn(itemPresets, edit.item.label)) throw Error("There is no " + edit.item.label + " to give.");
      if (!Number.isInteger(edit.item.count) || edit.item.count < 1) throw Error("Give a whole count of 1 or more.");
      if (items.some((item) => item.id === edit.item.id)) throw Error("The agent already holds that item.");
      return { ...holding, items: [...items, { ...edit.item }] };
    }
    case "remove":
      held(items, edit.item);
      return { ...holding, items: items.filter((item) => item.id !== edit.item) };
    case "count": {
      const item = held(items, edit.item);
      if (!Number.isInteger(edit.count) || edit.count < 1 || edit.count > 999) throw Error("Set a whole count from 1 to 999.");
      return { ...holding, items: items.map((entry) => (entry === item ? { ...entry, count: edit.count } : entry)) };
    }
    case "wear": {
      needs(packages, clothingPackage.id);
      if (!garmentById(edit.garment)) throw Error("There is no garment called " + edit.garment + ".");
      return { ...holding, clothes: wearGarment(holding.clothes ?? {}, edit.garment) };
    }
    case "take-off": {
      needs(packages, clothingPackage.id);
      const worn = holding.clothes?.[edit.slot];
      if (!worn) throw Error("Nothing is worn there.");
      return { ...holding, clothes: takeOffGarment(holding.clothes ?? {}, worn) };
    }
    case "card": {
      needs(packages, bankingPackage.id);
      const make = packageContents.find((entry) => entry.id === bankingPackage.id)?.items[edit.card];
      if (!make) throw Error("There is no card called " + edit.card + ".");
      const rest = items.filter((item) => item.label !== edit.card);
      if (!edit.on) return { ...holding, items: rest };
      if (rest.length !== items.length) return holding;
      return { ...holding, items: [...items, { id: "card-" + edit.card.replace(/\W+/g, "-"), ...make() }] };
    }
  }
}

/** The world record entry for an operator edit. */
export const editEntry = (agent: string, edit: LiveEdit, holding: Holding): EditEntry => ({ kind: "edit", by: "operator", agent, edit, holding });

const isHoldingEntry = (entry: { kind: string; agent?: unknown }): entry is (EditEntry | HoldingEntry) & { tick?: number } =>
  (entry.kind === "edit" || entry.kind === "holding") && typeof entry.agent === "string" && "holding" in entry;

/** What `agent` held at `tick`, read from the world record alone: the last edit or holding entry at or before it, or
 * its opening holding. Entries without a tick count from the start of the run. */
export function holdingAt(opening: Holding | undefined, record: readonly { kind: string; tick?: number; agent?: unknown }[], agent: string, tick: number): Holding | undefined {
  let found = opening;
  for (const entry of record) {
    if ((entry.tick ?? 0) > tick) break;
    if (isHoldingEntry(entry) && entry.agent === agent) found = entry.holding;
  }
  return found;
}
