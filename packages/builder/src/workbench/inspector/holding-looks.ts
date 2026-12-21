// How an agent's items and outfit look in the Inventory and Equipment parts, the same in the Tools tab (where a run
// starts) and the Live tab (what the running world holds now).
import {
  ITEM_KIND_NAMES, carriedNetworks, clothingSlotNames, clothingSlots, slotGarments, type Clothes, type ClothingSlot, type Item, type ItemPreset,
} from "@noopolis/model";
import { iconPaths, type IconName } from "@noopolis/ui";
import type { EquipmentArea, EquipmentSlot, InventoryChoice, InventorySlot, InventoryTone } from "@noopolis/ui/react";
import { garmentNote } from "./agent-clothes.ts";

// Each item's own icon when it has one, else its kind's, in its kind's colour.
const ITEM_ICONS: Record<string, IconName> = {
  cash: "coin", phone: "phone", laptop: "laptop", ticket: "ticket", key: "key", newspaper: "newspaper", "debit card": "card", "credit card": "credit",
};
const KIND_LOOKS: Record<Item["kind"], { icon: IconName; tone: InventoryTone }> = {
  money: { icon: "coin", tone: "gold" }, tool: { icon: "cog", tone: "blue" }, token: { icon: "ticket", tone: "coral" }, goods: { icon: "cube", tone: "green" },
};
const itemIcon = (item: Pick<Item, "kind" | "label">): IconName => ITEM_ICONS[item.label.toLowerCase()] ?? KIND_LOOKS[item.kind].icon;
const itemNote = (item: Item): string => ITEM_KIND_NAMES[item.kind] + (item.bundles?.length ? ", reaches " + carriedNetworks([item]).map((c) => c.recipe).join(", ") : "");

/** Items as inventory slots: money shows its count, tools do not count. */
export const itemSlots = (items: readonly Item[]): InventorySlot[] => items.map((item) => ({
  id: item.id, icon: itemIcon(item), label: item.label, count: item.count, showCount: item.kind === "money", tone: KIND_LOOKS[item.kind].tone, note: itemNote(item), countable: item.kind !== "tool",
}));

/** The add menu: every item preset the city offers. */
export const itemChoices = (presets: Readonly<Record<string, ItemPreset>>): InventoryChoice[] =>
  Object.entries(presets).map(([name, make]) => ({ value: name, label: name, icon: itemIcon(make()) }));

const SLOT_LOOKS: Record<ClothingSlot, { area: EquipmentArea; icon: IconName; tone: InventoryTone }> = {
  head: { area: "head", icon: "hat", tone: "blue" },
  top: { area: "chest", icon: "shirt", tone: "blue" },
  legs: { area: "legs", icon: "trousers", tone: "blue" },
  feet: { area: "feet", icon: "boot", tone: "blue" },
  outerwear: { area: "left", icon: "coat", tone: "gold" },
  accessory: { area: "right", icon: "bag", tone: "green" },
};
const iconOf = (name: string, fallback: IconName): IconName => (Object.hasOwn(iconPaths, name) ? (name as IconName) : fallback);

/** An outfit as the paper doll's slots, each with the garments it takes. */
export const outfitSlots = (clothes: Clothes): EquipmentSlot[] => clothingSlots.map((slot) => ({
  id: slot, label: clothingSlotNames[slot], ...SLOT_LOOKS[slot], value: clothes[slot],
  choices: slotGarments(slot).map((garment) => ({ value: garment.id, label: garment.name, icon: iconOf(garment.icon, SLOT_LOOKS[slot].icon), note: garmentNote(garment) })),
}));

export const isClothingSlot = (id: string): id is ClothingSlot => (clothingSlots as readonly string[]).includes(id);
