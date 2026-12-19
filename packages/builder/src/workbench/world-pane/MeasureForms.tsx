// The Measure panel's library and settings, laid out as the V33 board's right-hand sheets.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { Icon } from "@noopolis/ui/react";
import { SAMPLE_WINDOW, sampledWindow, type InstrumentKind, type PlaceReadings, type Sampling } from "./instrument-readings.ts";
import { Chart } from "./MeasureCharts.tsx";
import { scopeArt, scopesOf, type Scope } from "./instrument-scopes.ts";

export const KINDS: readonly { kind: InstrumentKind; label: string; icon: "people" | "footsteps"; blurb: string; cityBlurb: string }[] = [
  { kind: "queue", label: "Queue", icon: "people", blurb: "People waiting for service", cityBlurb: "People waiting" },
  { kind: "visits", label: "Visits", icon: "footsteps", blurb: "Arrivals seen while the world plays", cityBlurb: "Arrivals" },
];
// What the library lists but this build has no real source for yet: shown, never drawn with made-up lines.
export const UNAVAILABLE: readonly { label: string; blurb: string; icon: "vitals" | "nodes" | "bus" | "people" | "bank" | "chat" | "clock" | "cloud" | "coin" }[] = [
  { label: "Epidemiology", blurb: "New cases", icon: "vitals" },
  { label: "Information spread", blurb: "People reached", icon: "nodes" },
  { label: "Mobility", blurb: "Trip time", icon: "bus" },
  { label: "Social mixing", blurb: "Group contacts", icon: "people" },
  { label: "Wealth", blurb: "Bank balances", icon: "bank" },
  { label: "Mood", blurb: "Stress level", icon: "chat" },
  { label: "Policy outcomes", blurb: "Time saved", icon: "clock" },
  { label: "Forecast accuracy", blurb: "Mean error", icon: "cloud" },
];
export const SAMPLINGS: readonly Sampling[] = [5, 1];

export const placesOf = (project: Society): { id: string; name: string }[] =>
  project.teams.filter((team) => team.id !== project.rootGroupId).map((team) => ({ id: team.id, name: team.name }));

export interface FormValue { places: string[]; sampling: Sampling }

export interface LibraryProps {
  project: Society;
  placeLabel: string;
  installed: readonly string[];
  readingsFor: (scope: "place" | "city") => PlaceReadings | undefined;
  samplingOf: (kind: InstrumentKind) => Sampling;
  onPick: (kind: InstrumentKind, scope: "place" | "city") => void;
}

/** The Instrument library: this place's instruments, the whole city's, then what has no data source yet. */
export function Library({ project, placeLabel, installed, readingsFor, samplingOf, onPick }: LibraryProps): React.JSX.Element {
  return (
    <div className="v33-dock-body v33-meas-library">
      <p className="v33-meas-section"><Icon name="bank" /> {placeLabel}</p>
      <div className="v33-meas-tiles">
        {KINDS.map((k) => (
          <button key={k.kind} type="button" className="v33-meas-tile" data-instrument={k.kind} data-scope="place" data-installed={installed.includes(k.kind)} onClick={() => onPick(k.kind, "place")}>
            <Chart series={readingsFor("place")} kind={k.kind} sampling={samplingOf(k.kind)} label={`${k.label} readings`} />
            <b>{k.label}</b>
            <small>{installed.includes(k.kind) ? "Installed" : "Add"}</small>
          </button>
        ))}
        <div className="v33-meas-tile is-unavailable" aria-disabled="true"><b>Spending</b><small>No source yet</small></div>
      </div>
      <p className="v33-meas-section"><Icon name="globe" /> Across {project.name}</p>
      <div className="v33-meas-tiles v33-meas-tiles-wide">
        {KINDS.map((k) => (
          <button key={k.kind} type="button" className="v33-meas-tile is-wide" data-instrument={k.kind} data-scope="city" onClick={() => onPick(k.kind, "city")}>
            <Icon name={k.icon} />
            <span className="v33-meas-tile-copy"><b>City {k.label.toLowerCase()}</b><small>{k.cityBlurb}</small></span>
            <Chart series={readingsFor("city")} kind={k.kind} sampling={samplingOf(k.kind)} label={`${k.label} across the city`} />
          </button>
        ))}
        {UNAVAILABLE.map((u) => (
          <div key={u.label} className="v33-meas-tile is-wide is-unavailable" aria-disabled="true">
            <Icon name={u.icon} />
            <span className="v33-meas-tile-copy"><b>{u.label}</b><small>{u.blurb}</small></span>
          </div>
        ))}
      </div>
    </div>
  );
}

export interface InstrumentFormProps {
  project: Society;
  kind: InstrumentKind;
  installed: boolean;
  value: FormValue;
  readings: { scope: Scope; data: PlaceReadings | undefined }[];
  /** The tabs: the other instruments, to switch without leaving the form. */
  onKind: (kind: InstrumentKind) => void;
  onChange: (next: FormValue) => void;
  onSubmit: () => void;
  onRemove?: () => void;
}

const scopeGroups = (scopes: Scope[], taken: Set<string>, current: string): React.JSX.Element[] => {
  const out: React.JSX.Element[] = [];
  for (const [label, kind] of [["City", "city"], ["Districts", "district"], ["Places", "place"]] as const) {
    const items = scopes.filter((s) => s.kind === kind && (s.value === current || !taken.has(s.value)));
    if (items.length) out.push(<optgroup key={kind} label={label}>{items.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</optgroup>);
  }
  return out;
};

/** Settings (and install, the same form): instrument tabs, where it reads, the chart, sampling and one button. */
export function InstrumentForm({ project, kind, installed, value, readings, onKind, onChange, onSubmit, onRemove }: InstrumentFormProps): React.JSX.Element {
  const k = KINDS.find((entry) => entry.kind === kind) ?? KINDS[0]!;
  const scopes = scopesOf(project);
  const [first = "", second = ""] = value.places;
  const setScopes = (a: string, b: string): void => onChange({ ...value, places: [a, b].filter((id) => id && scopes.some((s) => s.value === id)) });
  const taken = new Set([first, second]);
  const art = scopeArt(project, scopes.find((s) => s.value === first));
  return (
    <>
      <div className="v33-meas-tabs" role="group" aria-label="Instruments">
        {KINDS.map((entry) => (
          <button key={entry.kind} type="button" className="v33-meas-tab" aria-pressed={entry.kind === kind} onClick={() => onKind(entry.kind)}>
            <Chart series={readings[0]?.data} kind={entry.kind} sampling={value.sampling} label={`${entry.label} readings`} />
            <b>{entry.label}</b>
          </button>
        ))}
        <div className="v33-meas-tab is-unavailable" aria-disabled="true"><b>Spending</b></div>
      </div>
      <label className="v33-meas-where">
        {art ? <span className="v33-meas-art" data-art={art} aria-hidden="true" /> : <Icon name={scopes.find((s) => s.value === first)?.kind === "place" ? "home" : "globe"} />}
        <span><b>{scopes.find((s) => s.value === first)?.label ?? "Busiest place so far"}</b><small>{k.blurb}</small></span>
        <select aria-label="Where to measure" value={first} onChange={(event) => setScopes(event.currentTarget.value, second)}>
          <option value="">Busiest place so far</option>
          {scopeGroups(scopes, taken, first)}
        </select>
        <Icon name="right" />
      </label>
      {first ? (
        <label className="v33-meas-field">
          <span>Compare with</span>
          <select value={second} onChange={(event) => setScopes(first, event.currentTarget.value)}>
            <option value="">No second place</option>
            {scopeGroups(scopes, taken, second)}
          </select>
        </label>
      ) : null}
      {readings.map(({ scope, data }) => {
        const list = sampledWindow(kind === "queue" ? (data?.queue ?? []) : (data?.visitSeries ?? []), value.sampling);
        const last = list.at(-1);
        return (
          <div key={scope.value} className="v33-meas-chart" data-place={scope.value}>
            <p className="v33-meas-chart-head">
              <span className="v33-meas-value">
                {last ? <><b>{last.value}</b> {kind === "queue" ? "waiting" : "visits"}{data && kind === "visits" ? <small> · {data.people.size} {data.people.size === 1 ? "person" : "people"}</small> : null}{data && kind === "queue" ? <small className="v33-meas-peak" data-peak={Math.max(...data.queue.map((r) => r.value))}> peak {Math.max(...data.queue.map((r) => r.value))}</small> : null}</> : <span className="v33-meas-empty">No readings yet</span>}
              </span>
              <Icon name={k.icon} />
            </p>
            {readings.length > 1 ? <p className="v33-meas-chart-place">{scope.label}</p> : null}
            <Chart series={data} kind={kind} sampling={value.sampling} label={`${k.label} readings at ${scope.label}`} large />
            <div className="v33-meas-axis"><span>{list[0]?.time ?? ""}</span><span>{last?.time ?? ""}</span></div>
          </div>
        );
      })}
      {kind === "queue" ? (
        <>
          <p className="v33-meas-sample"><span><Icon name="clock" /> Sample queue</span><b>Readings per {SAMPLE_WINDOW} ticks</b></p>
          <div className="v33-meas-switch" role="group" aria-label="Sampling">
            {SAMPLINGS.map((s) => (
              <button key={s} type="button" aria-pressed={value.sampling === s} onClick={() => onChange({ ...value, sampling: s })}>
                {s === 1 ? "Every tick" : "Every 5 ticks"} · {SAMPLE_WINDOW / s}
              </button>
            ))}
          </div>
        </>
      ) : <p className="v33-meas-sample"><span><Icon name="clock" /> Counts each arrival seen between frames</span></p>}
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
