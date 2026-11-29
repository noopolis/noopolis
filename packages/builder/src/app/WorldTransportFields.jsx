import * as React from "react";
import { PublicTransportFields } from "./PublicTransportFields.jsx";

export function WorldTransportFields({ settings, patch, update }) {
  const local = settings.modes.filter(mode => !mode.packageId);
  const selected = patch.modes ?? local.filter(mode => mode.enabled).map(mode => mode.id);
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
    <PublicTransportFields settings={settings} patch={patch} update={update} />
  </fieldset>;
}
