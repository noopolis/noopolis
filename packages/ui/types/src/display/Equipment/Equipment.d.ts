import * as React from "react";
import type { IconName } from "../../icons/index.ts";
import type { InventoryTone } from "../Inventory/Inventory.tsx";
/** Where a slot sits on the paper doll: down the middle (head, chest, legs, feet) or beside the chest. */
export type EquipmentArea = "head" | "chest" | "legs" | "feet" | "left" | "right";
export interface EquipmentChoice {
    value: string;
    label: string;
    icon: IconName;
    /** Short, right-aligned in the menu: "+8 warm". */
    note?: string | undefined;
}
export interface EquipmentSlot {
    id: string;
    /** The slot's name: "Head". */
    label: string;
    area: EquipmentArea;
    /** Drawn faintly while the slot is empty. */
    icon: IconName;
    /** What the slot holds, one of its choices' values. */
    value?: string | undefined;
    choices: readonly EquipmentChoice[];
    tone?: InventoryTone | undefined;
}
export interface EquipmentProps {
    /** What the doll holds, for screen readers: "Outfit". */
    label: string;
    slots: readonly EquipmentSlot[];
    onPick(slot: string, value: string): void;
    onClear(slot: string): void;
    /** The strip under the doll: an icon, a title and one short line. */
    summary?: {
        icon: IconName;
        title: string;
        note?: string | undefined;
        tone?: InventoryTone | undefined;
    } | undefined;
    /** Shows what each slot holds without a menu to change it: a past moment of a run. */
    readOnly?: boolean | undefined;
}
/** A game-style equipment screen: body slots laid out as a paper doll, each a tile that opens a compact menu to pick
 * what it holds or clear it (a pen shows on hover and focus), and a strip under the doll. */
export declare function Equipment({ label, slots, onPick, onClear, summary, readOnly }: EquipmentProps): React.JSX.Element;
