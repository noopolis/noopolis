// The Measure panel's library and install form: choose an instrument, one or two places and how often it reads.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { Icon } from "@noopolis/ui/react";
import { SAMPLE_WINDOW, type InstrumentKind, type Sampling } from "./instrument-readings.ts";

export const KINDS: readonly { kind: InstrumentKind; label: string; icon: "people" | "footsteps"; blurb: string }[] = [
  { kind: "queue", label: "Queue", icon: "people", blurb: "People waiting for service" },
  { kind: "visits", label: "Visits", icon: "footsteps", blurb: "Arrivals seen while the world plays" },
];
// What the library lists but this build has no real source for yet: shown, never faked.
export const UNAVAILABLE: readonly { label: string; blurb: string }[] = [
  { label: "Epidemiology", blurb: "New cases" },
  { label: "Information spread", blurb: "People reached" },
  { label: "Mobility", blurb: "Trip time" },
  { label: "Social mixing", blurb: "Group contacts" },
  { label: "Wealth", blurb: "Bank balances" },
  { label: "Mood", blurb: "Stress level" },
  { label: "Policy outcomes", blurb: "Time saved" },
  { label: "Forecast accuracy", blurb: "Mean error" },
];
export const SAMPLINGS: readonly Sampling[] = [5, 1];

export const placesOf = (project: Society): { id: string; name: string }[] =>
  project.teams.filter((team) => team.id !== project.rootGroupId).map((team) => ({ id: team.id, name: team.name }));

export interface FormValue { places: string[]; sampling: Sampling }

export interface InstrumentFormProps {
  project: Society;
  kind: InstrumentKind;
  installed: boolean;
  value: FormValue;
  onChange: (next: FormValue) => void;
  onSubmit: () => void;
  onRemove?: () => void;
}

/** Install and Settings in one: the same three choices, Source (the kind and place), Sampling, and a button that says which. */
export function InstrumentForm({ project, kind, installed, value, onChange, onSubmit, onRemove }: InstrumentFormProps): React.JSX.Element {
  const k = KINDS.find((entry) => entry.kind === kind) ?? KINDS[0]!;
  const places = placesOf(project);
  const [first = "", second = ""] = value.places;
  const setPlaces = (a: string, b: string): void => onChange({ ...value, places: [a, b].filter((id) => id && places.some((p) => p.id === id)) });
  const select = (label: string, current: string, set: (id: string) => void, none?: string): React.JSX.Element => (
    <label className="v33-meas-field">
      <span>{label}</span>
      <select value={current} onChange={(event) => set(event.currentTarget.value)}>
        {none !== undefined ? <option value="">{none}</option> : null}
        {places.filter((p) => p.id === current || (p.id !== first && p.id !== second)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
    </label>
  );
  return (
    <>
      <div className="v33-meas-place"><Icon name={k.icon} /><span><b>{k.label}</b><small>{k.blurb}</small></span></div>
      {select("Place", first, (id) => setPlaces(id, second), "Busiest place so far")}
      {first ? select("Compare with", second, (id) => setPlaces(first, id), "No second place") : null}
      {kind === "queue" ? (
        <>
          <p className="v33-meas-row"><span>Sampling: readings per {SAMPLE_WINDOW} ticks</span></p>
          <div className="v33-meas-switch" role="group" aria-label="Sampling">
            {SAMPLINGS.map((s) => (
              <button key={s} type="button" aria-pressed={value.sampling === s} onClick={() => onChange({ ...value, sampling: s })}>
                {s === 1 ? "Every tick" : "Every 5 ticks"} · {SAMPLE_WINDOW / s}
              </button>
            ))}
          </div>
        </>
      ) : <p className="v33-meas-row"><span>Counts each arrival seen between frames</span></p>}
      <p className="v33-meas-note">Counts start when you press play. Ticks the clock jumps over are not measured and show as a break in the line.</p>
      <div className="v33-dock-foot">
        {installed && onRemove ? <button type="button" className="v33-dock-pill" onClick={onRemove}><span>Remove</span></button> : null}
        <button type="button" className="v33-dock-pill is-accent" data-measure={installed ? "save" : "install"} onClick={onSubmit}>
          <Icon name={installed ? "check" : "plus"} /><span>{installed ? "Save settings" : "Install in this project"}</span>
        </button>
      </div>
    </>
  );
}
