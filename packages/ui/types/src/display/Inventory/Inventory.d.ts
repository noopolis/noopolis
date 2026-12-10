import * as React from "react";
import type { IconName } from "../../icons/index.ts";
export type InventoryTone = "neutral" | "gold" | "blue" | "green" | "coral";
export interface InventorySlot {
    id: string;
    icon: IconName;
    label: string;
    /** Shown as a badge when more than one, or always for money. */
    count?: number | undefined;
    showCount?: boolean | undefined;
    tone?: InventoryTone | undefined;
    /** One short line under the name when selected: "Money", "Tool, reaches internet". */
    note?: string | undefined;
    /** Whether the selected slot gets a - count + stepper. */
    countable?: boolean | undefined;
}
export interface InventoryChoice {
    value: string;
    label: string;
    icon: IconName;
}
export interface InventoryProps {
    /** What the grid holds, for screen readers: "Starting items". */
    label: string;
    slots: readonly InventorySlot[];
    /** The grid shows at least this many slots, empty ones dashed. */
    size?: number | undefined;
    selected?: string | undefined;
    onSelect(id: string | undefined): void;
    addLabel: string;
    choices: readonly InventoryChoice[];
    onAdd(value: string): void;
    onCount?(id: string, count: number): void;
    onRemove(id: string): void;
    /** Shows the slots and their details without add, count or remove: a past moment of a run. */
    readOnly?: boolean | undefined;
}
/** A game-style inventory: a grid of slots with an icon and a count, empty slots, and a + slot to add from a list. */
export declare function Inventory({ label, slots, size, selected, onSelect, addLabel, choices, onAdd, onCount, onRemove, readOnly }: InventoryProps): React.JSX.Element;
