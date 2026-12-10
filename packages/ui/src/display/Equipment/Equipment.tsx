import * as React from "react";
import { Menu } from "@base-ui/react/menu";
import type { IconName } from "../../icons/index.ts";
import { Icon } from "../../icons/Icon.tsx";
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
  summary?: { icon: IconName; title: string; note?: string | undefined; tone?: InventoryTone | undefined } | undefined;
  /** Shows what each slot holds without a menu to change it: a past moment of a run. */
  readOnly?: boolean | undefined;
}

/** A game-style equipment screen: body slots laid out as a paper doll, each a tile that opens a compact menu to pick
 * what it holds or clear it (a pen shows on hover and focus), and a strip under the doll. */
export function Equipment({ label, slots, onPick, onClear, summary, readOnly }: EquipmentProps): React.JSX.Element {
  return (
    <div className="ds-equipment">
      <div className="ds-equipment-doll" role="list" aria-label={label}>
        {slots.map((slot) => <SlotTile key={slot.id} slot={slot} onPick={onPick} onClear={onClear} readOnly={readOnly} />)}
      </div>
      {summary && (
        <div className={"ds-inventory-detail is-" + (summary.tone ?? "neutral")}>
          <span className="ds-inventory-detail-icon"><Icon name={summary.icon} /></span>
          <span className="ds-inventory-detail-text">
            <strong>{summary.title}</strong>
            {summary.note && <span>{summary.note}</span>}
          </span>
        </div>
      )}
    </div>
  );
}

function SlotTile({ slot, onPick, onClear, readOnly }: { slot: EquipmentSlot } & Pick<EquipmentProps, "onPick" | "onClear" | "readOnly">): React.JSX.Element {
  const worn = slot.choices.find((choice) => choice.value === slot.value);
  const name = slot.label + ": " + (worn?.label ?? "empty");
  const look = "ds-inventory-slot ds-equipment-slot is-" + (worn ? slot.tone ?? "neutral" : "open");
  const face = (
    <>
      <Icon name={worn?.icon ?? slot.icon} />
      {worn && <span className="ds-inventory-name">{worn.label}</span>}
    </>
  );
  if (readOnly) return (
    <div role="listitem" className={"ds-equipment-cell is-" + slot.area}>
      <span className={look + " is-readonly"} role="img" aria-label={name} title={name}>{face}</span>
      <span className="ds-equipment-label" aria-hidden="true">{slot.label}</span>
    </div>
  );
  return (
    <div role="listitem" className={"ds-equipment-cell is-" + slot.area}>
      <Menu.Root>
        <Menu.Trigger className={look} aria-label={name} title={name + ". Click to change."}>
          {face}
          <span className="ds-equipment-edit" aria-hidden="true"><Icon name="edit" /></span>
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner sideOffset={6} align="center" className="ui-dropdown-positioner">
            <Menu.Popup className="ui-dropdown-menu ds-equipment-menu" aria-label={slot.label}>
              {slot.choices.map((choice) => {
                const on = choice.value === slot.value;
                return (
                  <Menu.Item key={choice.value} className={"ui-dropdown-option" + (on ? " is-selected" : "")} onClick={() => onPick(slot.id, choice.value)}>
                    <Icon name={choice.icon} />
                    <span className="t-clip">{choice.label}</span>
                    {choice.note && <small>{choice.note}</small>}
                    {on && <Icon name="check" />}
                  </Menu.Item>
                );
              })}
              {worn && (
                <>
                  <Menu.Separator className="ui-dropdown-sep" />
                  <Menu.Item className="ui-dropdown-option" onClick={() => onClear(slot.id)}>
                    <Icon name="x" />
                    <span>Clear {slot.label.toLowerCase()}</span>
                  </Menu.Item>
                </>
              )}
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
      <span className="ds-equipment-label" aria-hidden="true">{slot.label}</span>
    </div>
  );
}
