// The personal transport editor: which vehicles residents use, each one's look, and its rules (a preset, then
// route choice, speed, parking, share of trips and sharing, each left to the preset or set here).
import * as React from "react";
import {
  choiceLabels, parkingChoices, pathChoices, personalVehicleIds, personalVehicleKinds, vehicleSharing,
  type PersonalTransport, type PersonalVehicle, type PersonalVehicleId, type Society, type VehicleRules,
} from "@noopolis/model";
import { Icon } from "../../ui/components.ts";
import { personalTransport, resolvedPersonalVehicles, savePersonalTransport } from "../../simulation/world/index.ts";
import { openDialog } from "../shared/index.ts";

type RuleKey = keyof VehicleRules;

function Choice<T extends string>({ label, value, options, preset, onChange }: {
  label: string; value: T | undefined; options: readonly T[]; preset: string; onChange(next: T | undefined): void;
}): React.JSX.Element {
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value ?? ""} onChange={(e) => onChange(options.find((option) => option === e.target.value))}>
        <option value="">{"Preset: " + (choiceLabels[preset] ?? preset)}</option>
        {options.map((option) => <option key={option} value={option}>{choiceLabels[option] ?? option}</option>)}
      </select>
    </label>
  );
}

function NumberRule({ label, value, preset, min, max, step, onChange }: {
  label: string; value: number | undefined; preset: number; min: number; max: number; step: number; onChange(next: number | undefined): void;
}): React.JSX.Element {
  return (
    <label className="field">
      <span>{label}</span>
      <input type="number" min={min} max={max} step={step} value={value ?? ""} placeholder={"Preset: " + preset}
        onChange={(e) => onChange(e.target.value === "" ? undefined : Number(e.target.value))} />
    </label>
  );
}

function VehicleCard({ id, vehicle, project, set }: {
  id: PersonalVehicleId; vehicle: PersonalVehicle | undefined; project: Society;
  set(next: PersonalVehicle | undefined): void;
}): React.JSX.Element {
  const kind = personalVehicleKinds[id];
  const rules = vehicle?.rules ?? {};
  // The rules the preset alone gives, so each field shows what leaving it blank means.
  const presetOnly = vehicle && resolvedPersonalVehicles(project, { vehicles: { [id]: { ...vehicle, rules: {} } } })[0];
  const rule = <K extends RuleKey>(key: K, next: VehicleRules[K] | undefined): void => {
    const updated: VehicleRules = { ...rules };
    if (next === undefined) delete updated[key];
    else updated[key] = next;
    set({ ...vehicle, rules: updated });
  };
  const preset = kind.presets.find((each) => each.id === (vehicle?.preset ?? kind.presets[0]?.id));
  const shared = (rules.sharing ?? presetOnly?.sharing) === "shared";
  return (
    <section className={"pt-vehicle" + (vehicle ? " is-on" : "")} aria-label={kind.name}>
      <label className="pt-vehicle-head">
        <input type="checkbox" checked={!!vehicle} onChange={() => set(vehicle ? undefined : { look: kind.looks[0]!.id, preset: kind.presets[0]!.id })} />
        <strong>{kind.name}</strong>
        <small>{kind.network === "cycle" ? "Rides cycle paths and lanes" : "Drives the road network"}</small>
      </label>
      {vehicle && presetOnly && (
        <div className="pt-vehicle-body">
          <div className="sim-edit-grid">
            <label className="field">
              <span>Look</span>
              <select value={vehicle.look ?? kind.looks[0]!.id} onChange={(e) => set({ ...vehicle, look: e.target.value })}>
                {kind.looks.map((look) => <option key={look.id} value={look.id}>{look.name}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Behavior preset</span>
              <select value={preset?.id ?? ""} onChange={(e) => set({ ...vehicle, preset: e.target.value })}>
                {kind.presets.map((each) => <option key={each.id} value={each.id}>{each.name}</option>)}
              </select>
            </label>
          </div>
          {preset && <p className="pt-preset-note">{preset.description}</p>}
          <div className="pt-rules">
            {kind.network === "cycle" && (
              <Choice label="Routes" value={rules.paths} options={pathChoices.cycle} preset={presetOnly.paths}
                onChange={(next) => rule("paths", next)} />
            )}
            <NumberRule label="Speed (km/h)" value={rules.speedKmh} preset={presetOnly.speedKmh} min={5} max={60} step={1}
              onChange={(next) => rule("speedKmh", next)} />
            <NumberRule label="Share of trips (%)" value={rules.share === undefined ? undefined : Math.round(rules.share * 1000) / 10}
              preset={Math.round(presetOnly.share * 1000) / 10} min={0} max={60} step={0.5}
              onChange={(next) => rule("share", next === undefined ? undefined : next / 100)} />
            <Choice label="Owned or shared" value={rules.sharing} options={vehicleSharing} preset={presetOnly.sharing}
              onChange={(next) => rule("sharing", next)} />
            {shared ? (
              <p className="pt-preset-note">{kind.network === "cycle" ? "Shared vehicles wait only at bike racks, a dozen to a rack." : "Shared cars wait only in car parks, a dozen to each."}</p>
            ) : (
              <Choice label="Parking" value={rules.parking} options={parkingChoices[kind.network]} preset={presetOnly.parking}
                onChange={(next) => rule("parking", next)} />
            )}
          </div>
        </div>
      )}
      {!vehicle && <p className="pt-off">Not used in this city.</p>}
    </section>
  );
}

function PersonalTransportForm({ s, done }: { s: Society; done: () => void }): React.JSX.Element {
  const [draft, setDraft] = React.useState<PersonalTransport>(() => structuredClone(personalTransport(s)));
  const [error, setError] = React.useState<string | null>(null);
  const close = (node: Element): void => { node.closest("dialog")?.close(); };
  function submit(event: React.FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    try {
      savePersonalTransport(s, draft);
      done();
      close(event.currentTarget);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : String(problem));
    }
  }
  return (
    <form className="sim-edit-form pt-form" onSubmit={submit}>
      <header className="form-head sim-edit-head">
        <h2 id="form-title">Personal transport</h2>
        <button type="button" className="icon-btn cancel" aria-label="Close" onClick={(e) => close(e.currentTarget)}>
          <Icon name="x" />
        </button>
      </header>
      <div className="form-body sim-edit-body pt-body">
        <p className="sim-edit-hint">Pick the vehicles residents own or share. The look only changes how each is drawn; the rules change how it moves.</p>
        {personalVehicleIds.map((id) => (
          <VehicleCard key={id} id={id} vehicle={draft.vehicles[id]} project={s}
            set={(next) => {
              const vehicles = { ...draft.vehicles };
              if (next) vehicles[id] = next;
              else delete vehicles[id];
              setDraft({ vehicles });
              setError(null);
            }} />
        ))}
        {error && <p className="form-error sim-edit-error" role="alert">{error}</p>}
      </div>
      <footer className="form-foot sim-edit-foot">
        <button type="button" className="button quiet cancel" onClick={(e) => close(e.currentTarget)}>Cancel</button>
        <button type="submit" className="button ink">Save transport</button>
      </footer>
    </form>
  );
}

export function editPersonalTransport(s: Society, done: () => void): void {
  openDialog(<PersonalTransportForm s={s} done={done} />);
}
