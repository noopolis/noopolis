// The World builder's civic places: a city hall, courthouse, temple and the rest, named in the project's skin.
import { Card } from "@noopolis/ui/react";
import * as React from "react";
import { civicPlaceKindIds, civicPlaces, type CivicPlaceKind } from "@noopolis/model";

export interface WorldCivicPlacesProps {
  names: Partial<Record<CivicPlaceKind, string>>;
  chosen: readonly CivicPlaceKind[];
  onToggle(kind: CivicPlaceKind, enabled: boolean): void;
}

export function WorldCivicPlaces({ names, chosen, onToggle }: WorldCivicPlacesProps): React.JSX.Element {
  return (
    <section className="wb-section" aria-label="Civic places">
      <div className="activity-section-head">
        <h3 className="t-caption activity-section-title">Civic places</h3>
        <span className="activity-count">{chosen.length}</span>
      </div>
      <small className="wb-hint">Each place takes one working resident as its staff, on a lot in the busiest neighborhood.</small>
      <div className="wb-card-list">
        {civicPlaceKindIds.map((kind) => {
          const { hours, staff } = civicPlaces[kind];
          const name = names[kind] ?? civicPlaces[kind].label;
          return (
            <Card key={kind}><div className="wb-option-body">
              <label className="wb-check-row">
                <input
                  type="checkbox"
                  checked={chosen.includes(kind)}
                  onChange={(e) => onToggle(kind, e.target.checked)}
                />
                <span>{"Place a " + name.toLowerCase()}</span>
              </label>
              <small>{"Open " + hours.join(" to ") + ", staffed by a " + staff.toLowerCase() + "."}</small>
            </div></Card>
          );
        })}
      </div>
    </section>
  );
}
