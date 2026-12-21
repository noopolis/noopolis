// City buses and rail service fields, shared by the World builder and the live session settings.
import * as React from "react";
import { NumberInput } from "@noopolis/ui/react";
import type { WorldTransport } from "../../simulation/world/index.ts";

// A transport edit in progress: the local modes chosen, the bus fleet and the rail service.
export interface ServicePatch {
  modes?: string[];
  buses?: { enabled: boolean; count: number | null };
  rail?: { mode: string | null };
}

export interface PublicTransportFieldsProps {
  settings: Pick<WorldTransport, "buses" | "rail">;
  patch: ServicePatch;
  update(patch: ServicePatch): void;
  canExpandLayout?: boolean | undefined;
  expandingLayout?: boolean | undefined;
  onExpandLayout?: ((targetBuses: number) => void) | undefined;
}

export function PublicTransportFields({
  settings, patch, update, canExpandLayout, expandingLayout, onExpandLayout,
}: PublicTransportFieldsProps): React.JSX.Element {
  const id = React.useId();
  const bus = patch.buses ?? settings.buses, rail = patch.rail ?? settings.rail;
  const maxBuses = settings.buses.max;
  const overCap = maxBuses != null && bus.count != null && bus.count > maxBuses;
  const targetBuses = overCap && bus.count != null ? bus.count : (maxBuses ?? 0) + 1;
  return <>
    {settings.buses.locked ? <small>Bus stops and fleet are defined in your Simfile.</small> :
      (settings.buses.available || settings.buses.enabled) && <>
        <label className="service-choice"><input name="busService" type="checkbox" checked={bus.enabled}
          onChange={event => update({ buses: { enabled: event.target.checked, count: bus.count ?? null } })} />City buses</label>
        {bus.enabled && <>
          <label className="field"><span>Buses in service</span>
            <NumberInput name="busCount" min="1" max={onExpandLayout ? undefined : (maxBuses || undefined)} step="1" value={bus.count ?? ""}
              aria-describedby={id} placeholder={"Automatic (" + settings.buses.automatic + ")"}
              onChange={event => update({ buses: { enabled: true, count: event.target.value === "" ? null : Number(event.target.value) } })} />
          </label>
          {maxBuses != null && (
            <div className="wb-bus-cap" data-over-cap={overCap ? "true" : undefined}>
              <small id={id}>
                {overCap
                  ? `This street layout has bus bays for up to ${maxBuses} ${maxBuses === 1 ? "bus" : "buses"}. Expanding the street layout adds more blocks and stops.`
                  : `This street layout has bus bays for up to ${maxBuses} ${maxBuses === 1 ? "bus" : "buses"}. Add blocks to increase capacity.`}
              </small>
              {onExpandLayout && canExpandLayout && (
                <button
                  type="button"
                  className={overCap ? "button ink wb-expand-btn" : "button outline wb-expand-btn"}
                  disabled={expandingLayout}
                  onClick={() => onExpandLayout(targetBuses)}
                >
                  {expandingLayout
                    ? "Expanding layout..."
                    : overCap
                      ? `Expand street layout for ${targetBuses} buses`
                      : "Expand street layout"}
                </button>
              )}
            </div>
          )}
        </>}
      </>}
    {settings.rail.locked ? <small>The {settings.rail.mode} timetable is defined in your Simfile.</small> :
      (settings.rail.available || settings.rail.mode) && <label className="field"><span>Rail service</span>
        <select name="railService" value={rail.mode || ""} onChange={event => update({ rail: { mode: event.target.value || null } })}>
          <option value="">No rail service</option><option value="train">Train</option><option value="tram">Tram</option>
        </select></label>}
  </>;
}
