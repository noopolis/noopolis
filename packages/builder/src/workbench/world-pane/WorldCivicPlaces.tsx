// The World builder's civic places: a city hall, courthouse, temple and the rest, named in the project's skin.
import * as React from "react";
import { civicPlaceKindIds, civicPlaces, type CivicPlaceKind } from "@noopolis/model";

export interface WorldCivicPlacesProps {
  names: Partial<Record<CivicPlaceKind, string>>;
  chosen: readonly CivicPlaceKind[];
  onToggle(kind: CivicPlaceKind, enabled: boolean): void;
}

export function WorldCivicPlaces({ names, chosen, onToggle }: WorldCivicPlacesProps): React.JSX.Element {
  return <details className="builder-life builder-civic"><summary>Civic places</summary>
    <small>Each place takes one working resident as its staff, on a lot in the busiest neighborhood.</small>
    {civicPlaceKindIds.map((kind) => {
      const { hours, staff } = civicPlaces[kind], name = names[kind] ?? civicPlaces[kind].label;
      return <div className="builder-facility" key={kind}>
        <label><input type="checkbox" checked={chosen.includes(kind)} onChange={(e) => onToggle(kind, e.target.checked)} />
          {"Place a " + name.toLowerCase()}</label>
        <small>{"Open " + hours.join(" to ") + ", staffed by a " + staff.toLowerCase() + "."}</small>
      </div>;
    })}
  </details>;
}
