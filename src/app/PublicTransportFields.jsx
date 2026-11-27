import * as React from "react";
import { authoredTransportModes, configurePublicTransport, effectivePublicTransport, transportCity } from "../public-transport.js";

export function applyTransportFields(next, previous, form, capacity) {
  if (!form.has("editPublicTransport")) return;
  const native = authoredTransportModes(previous);
  const selected = {};
  if (native.buses) selected.buses = native.buses;
  else if (form.has("busService")) {
    const count = String(form.get("busCount") || "").trim();
    selected.buses = count ? { count: Number(count) } : {};
  }
  if (native.rail) selected.rail = native.rail;
  else if (form.get("railService")) selected.rail = { mode: form.get("railService") };
  const old = effectivePublicTransport(previous);
  if (old.buses?.count === selected.buses?.count && !!old.buses === !!selected.buses && old.rail?.mode === selected.rail?.mode) return;
  configurePublicTransport(next, selected, capacity);
}

export function PublicTransportFields({ project, capacity }) {
  const current = effectivePublicTransport(project);
  const native = authoredTransportModes(project);
  const [buses, setBuses] = React.useState(!!current.buses);
  const id = React.useId();
  if (!transportCity(project) && !current.buses && !current.rail) return null;
  return <fieldset className="public-transport-settings"><legend>Public transport</legend>
    <input type="hidden" name="editPublicTransport" value="1" />
    {!capacity.maxBuses && !current.buses && <small>Add groups along connected streets to place bus stops.</small>}
    {native.buses ? <p>Bus stops and fleet are defined in your Simfile.</p> : (capacity.maxBuses > 0 || current.buses) && <>
      <div className="live-transport"><label><input name="busService" type="checkbox" checked={buses}
        onChange={event => setBuses(event.target.checked)} />City buses</label></div>
      {buses && <><label>Buses in service<input name="busCount" type="number" step="1" min="1" max={capacity.maxBuses}
        aria-describedby={id} defaultValue={current.buses?.count ?? ""} placeholder={"Automatic (" + capacity.defaultBuses + ")"} /></label>
        <small id={id}>Up to {capacity.maxBuses} {capacity.maxBuses === 1 ? "bus" : "buses"} can leave the station on these streets.</small></>}
    </>}
    {native.rail ? <p>The {native.rail.mode} timetable is defined in your Simfile.</p> : (capacity.rail || current.rail) &&
      <label>Rail service<select name="railService" defaultValue={current.rail?.mode || ""}>
        <option value="">No rail service</option><option value="train">Train</option><option value="tram">Tram</option>
      </select></label>}
  </fieldset>;
}
