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
export function Inventory({ label, slots, size = 8, selected, onSelect, addLabel, choices, onAdd, onCount, onRemove, readOnly }: InventoryProps): React.JSX.Element {
  const empty = Math.max(0, size - slots.length - (readOnly ? 0 : 1));
  const chosen = slots.find((slot) => slot.id === selected);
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
        {!readOnly && <Menu.Root>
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
        </Menu.Root>}
        {Array.from({ length: empty }, (_, index) => <span key={"empty-" + index} className="ds-inventory-slot is-empty" aria-hidden="true" />)}
      </div>
      {chosen && <SlotDetail slot={chosen} onCount={readOnly ? undefined : onCount} onRemove={readOnly ? undefined : () => { onRemove(chosen.id); onSelect(undefined); }} />}
    </div>
  );
}

// The selected slot, under the grid: its icon, name and note, a stepper when it counts, and remove.
function SlotDetail({ slot, onCount, onRemove }: { slot: InventorySlot; onCount: InventoryProps["onCount"]; onRemove: (() => void) | undefined }): React.JSX.Element {
  const count = slot.count ?? 1;
  const set = (next: number): void => onCount?.(slot.id, Math.min(999, Math.max(1, next)));
  return (
    <div className={"ds-inventory-detail is-" + (slot.tone ?? "neutral")}>
      <span className="ds-inventory-detail-icon"><Icon name={slot.icon} /></span>
      <span className="ds-inventory-detail-text">
        <strong>{slot.label}</strong>
        {slot.note && <span>{slot.note}</span>}
      </span>
      {slot.countable && onCount && (
        <span className="ds-inventory-stepper">
          <button type="button" aria-label={"Fewer " + slot.label} disabled={count <= 1} onClick={() => set(count - 1)}><Icon name="minus" /></button>
          <input type="number" min={1} max={999} aria-label={"How many " + slot.label} value={count}
            onChange={(event) => set(Math.floor(Number(event.target.value) || 1))} />
          <button type="button" aria-label={"More " + slot.label} onClick={() => set(count + 1)}><Icon name="plus" /></button>
        </span>
      )}
      {onRemove && <button type="button" className="ds-inventory-remove" aria-label={"Remove " + slot.label} title={"Remove " + slot.label} onClick={onRemove}><Icon name="trash" /></button>}
    </div>
  );
}
