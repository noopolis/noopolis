import * as React from "react";
import { Icon } from "../../icons/Icon.tsx";

export interface AddRowProps {
  /** The pickers that choose what to add: one or two compact selects. */
  children: React.ReactNode;
  /** The add button's accessible name, such as "Add item". */
  addLabel: string;
  /** False until something is picked. */
  canAdd: boolean;
  onAdd(): void;
  className?: string | undefined;
}

/** Pick something, then press +: the last row of a list you add to (items, bundles, ties). */
export function AddRow({ children, addLabel, canAdd, onAdd, className }: AddRowProps): React.JSX.Element {
  return (
    <div className={"ds-add-row" + (className ? " " + className : "")}>
      {children}
      <button type="button" className="icon-btn ds-add-row-btn" aria-label={addLabel} title={addLabel} disabled={!canAdd} onClick={onAdd}>
        <Icon name="plus" />
      </button>
    </div>
  );
}
