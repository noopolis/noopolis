// The World builder's transport section: local travel modes, then buses and rail.
import { Card } from "@noopolis/ui/react";
import * as React from "react";
import type { WorldTransport } from "../../simulation/world/index.ts";
import { PublicTransportFields, type ServicePatch } from "../shared/index.ts";

export interface WorldTransportFieldsProps {
  settings: WorldTransport;
  patch: ServicePatch;
  update(patch: ServicePatch): void;
  canExpandLayout?: boolean | undefined;
  expandingLayout?: boolean | undefined;
  onExpandLayout?: ((targetBuses: number) => void) | undefined;
}

export function WorldTransportFields({
  settings, patch, update, canExpandLayout, expandingLayout, onExpandLayout,
}: WorldTransportFieldsProps): React.JSX.Element {
  const local = settings.modes.filter((mode) => !mode.packageId);
  const selected = patch.modes ?? local.filter((mode) => mode.enabled).map((mode) => mode.id);

  function toggle(id: string): void {
    update({ modes: selected.includes(id) ? selected.filter((mode) => mode !== id) : [...selected, id] });
  }

  return (
    <>
      <section className="wb-section" aria-label="Local travel">
        <div className="activity-section-head">
          <h3 className="t-caption activity-section-title">Local travel</h3>
        </div>
        <div className="travel-choices">
          {local
            .filter((mode) => mode.available)
            .map((mode) =>
              mode.locked ? (
                <span key={mode.id} className="travel-fixed">
                  {mode.label}
                  {mode.id === "walk" ? " · always on" : ""}
                </span>
              ) : (
                <label className="travel-choice" key={mode.id}>
                  <input type="checkbox" checked={selected.includes(mode.id)} onChange={() => toggle(mode.id)} />
                  <span>{mode.label}</span>
                </label>
              ),
            )}
        </div>
        {!settings.editableTrips && <small className="wb-hint">Travel routes are defined in the project's Simfile.</small>}
      </section>

      <section className="wb-section" aria-label="Public transit">
        <div className="activity-section-head">
          <h3 className="t-caption activity-section-title">Public transit</h3>
        </div>
        <Card><div className="wb-option-body">
          <PublicTransportFields
            settings={settings}
            patch={patch}
            update={update}
            canExpandLayout={canExpandLayout}
            expandingLayout={expandingLayout}
            onExpandLayout={onExpandLayout}
          />
        </div></Card>
      </section>
    </>
  );
}
