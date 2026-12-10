import * as React from "react";
import { Menu } from "@base-ui/react/menu";
import type { IconName } from "../../icons/index.ts";
import { Icon } from "../../icons/Icon.tsx";

export type InventoryTone = "neutral" | "gold" | "blue" | "green" | "coral";

export interface InventorySlot {
  id: string;
  icon: IconName;
  label: string;
  /** Shown as a badge when more than one, or always for money. */
  count?: number | undefined;
  showCount?: boolean | undefined;
  tone?: InventoryTone | undefined;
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
  /** What the selected slot shows under the grid: its name, count and remove. */
  detail?: React.ReactNode;
}

/** A game-style inventory: a grid of slots with an icon and a count, empty slots, and a + slot to add from a list. */
export function Inventory({ label, slots, size = 8, selected, onSelect, addLabel, choices, onAdd, detail }: InventoryProps): React.JSX.Element {
  const empty = Math.max(0, size - slots.length - 1);
  return (
    <div className="ds-inventory">
      <div className="ds-inventory-grid" role="list" aria-label={label}>
        {slots.map((slot) => {
          const on = slot.id === selected;
          return (
            <button
              key={slot.id}
              type="button"
              role="listitem"
              className={"ds-inventory-slot is-" + (slot.tone ?? "neutral") + (on ? " is-selected" : "")}
              aria-pressed={on}
              aria-label={slot.label + (slot.count && (slot.showCount || slot.count > 1) ? ", " + slot.count : "")}
              title={slot.label}
              onClick={() => onSelect(on ? undefined : slot.id)}
            >
              <Icon name={slot.icon} />
              <span className="ds-inventory-name">{slot.label}</span>
              {slot.count !== undefined && (slot.showCount || slot.count > 1) && <span className="ds-inventory-count">{slot.count}</span>}
            </button>
          );
        })}
        <Menu.Root>
          <Menu.Trigger className="ds-inventory-slot is-add" aria-label={addLabel} title={addLabel}>
            <Icon name="plus" />
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner sideOffset={6} align="start" className="ui-dropdown-positioner">
              <Menu.Popup className="ui-dropdown-menu" aria-label={addLabel}>
                {choices.map((choice) => (
                  <Menu.Item key={choice.value} className="ui-dropdown-option" onClick={() => onAdd(choice.value)}>
                    <Icon name={choice.icon} />
                    <span className="t-clip">{choice.label}</span>
                  </Menu.Item>
                ))}
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
        {Array.from({ length: empty }, (_, index) => <span key={"empty-" + index} className="ds-inventory-slot is-empty" aria-hidden="true" />)}
      </div>
      {detail && <div className="ds-inventory-detail">{detail}</div>}
    </div>
  );
}
