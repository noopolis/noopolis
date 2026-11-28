import * as React from "react";

export function WorldTransportFields({ settings, patch, update }) {
  const local = settings.modes.filter(mode => !mode.packageId);
  const selected = patch.modes ?? local.filter(mode => mode.enabled).map(mode => mode.id);
  const bus = patch.buses ?? settings.buses, rail = patch.rail ?? settings.rail;
  const count = bus.count ?? "";
  function toggle(id) {
    update({ modes: selected.includes(id) ? selected.filter(mode => mode !== id) : [...selected, id] });
  }
  return <fieldset className="builder-section"><legend>Transport</legend>
    <div className="travel-choices">{local.filter(mode => mode.available).map(mode =>
      mode.locked ? <span key={mode.id} className="travel-fixed">{mode.label}{mode.id === "walk" ? " · always available" : ""}</span> :
        <label className="travel-choice" key={mode.id}>
          <input type="checkbox" checked={selected.includes(mode.id)} onChange={() => toggle(mode.id)} />{mode.label}
        </label>)}</div>
    {!settings.editableTrips && <small>Travel routes are defined in the project’s Simfile.</small>}
    {settings.buses.locked ? <small>The bus service uses its authored timetable.</small> :
      (settings.buses.available || settings.buses.enabled) && <>
        <label className="service-choice"><input type="checkbox" checked={bus.enabled}
          onChange={event => update({ buses: { enabled: event.target.checked, count: bus.count ?? null } })} />City buses</label>
        {bus.enabled && <label className="field"><span>Buses in service</span>
          <input type="number" min="1" max={settings.buses.max || undefined} step="1" value={count}
            placeholder={"Automatic (" + settings.buses.automatic + ")"}
            onChange={event => update({ buses: { enabled: true, count: event.target.value === "" ? null : Number(event.target.value) } })} />
          <small>The street layout fits up to {settings.buses.max}.</small></label>}
      </>}
    {settings.rail.locked ? <small>The {settings.rail.mode} service uses its authored timetable.</small> :
      (settings.rail.available || settings.rail.mode) && <label className="field"><span>Rail service</span>
        <select value={rail.mode || ""} onChange={event => update({ rail: { mode: event.target.value || null } })}>
          <option value="">No rail service</option><option value="train">Train</option><option value="tram">Tram</option>
        </select></label>}
  </fieldset>;
}
