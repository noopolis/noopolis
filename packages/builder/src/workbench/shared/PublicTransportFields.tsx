// City buses and rail service fields, shared by the World builder and the live session settings.
import * as React from "react";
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
}

export function PublicTransportFields({ settings, patch, update }: PublicTransportFieldsProps): React.JSX.Element {
  const id = React.useId();
  const bus = patch.buses ?? settings.buses, rail = patch.rail ?? settings.rail;
  return <>
    {settings.buses.locked ? <small>Bus stops and fleet are defined in your Simfile.</small> :
      (settings.buses.available || settings.buses.enabled) && <>
        <label className="service-choice"><input name="busService" type="checkbox" checked={bus.enabled}
          onChange={event => update({ buses: { enabled: event.target.checked, count: bus.count ?? null } })} />City buses</label>
        {bus.enabled && <><label className="field"><span>Buses in service</span>
          <input name="busCount" type="number" min="1" max={settings.buses.max || undefined} step="1" value={bus.count ?? ""}
            aria-describedby={id} placeholder={"Automatic (" + settings.buses.automatic + ")"}
            onChange={event => update({ buses: { enabled: true, count: event.target.value === "" ? null : Number(event.target.value) } })} />
        </label><small id={id}>The street layout fits up to {settings.buses.max} {settings.buses.max === 1 ? "bus" : "buses"}.</small></>}
      </>}
    {settings.rail.locked ? <small>The {settings.rail.mode} timetable is defined in your Simfile.</small> :
      (settings.rail.available || settings.rail.mode) && <label className="field"><span>Rail service</span>
        <select name="railService" value={rail.mode || ""} onChange={event => update({ rail: { mode: event.target.value || null } })}>
          <option value="">No rail service</option><option value="train">Train</option><option value="tram">Tram</option>
        </select></label>}
  </>;
}
