// The Measure panel's library and settings, laid out as the V33 board's right-hand sheets.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { Icon } from "@noopolis/ui/react";
import { SAMPLE_WINDOW, sampledWindow, seriesOf, type InstrumentKind, type PlaceReadings, type Sampling } from "./instrument-readings.ts";
import { CASE_LEVELS, HEALTH_THRESHOLDS, MIN_GROUP, SYMPTOMS, type InstrumentOptions } from "./instrument-vitals.ts";
import { Chart } from "./MeasureCharts.tsx";
import { Readout, SpendReadout, SpreadReadout } from "./MeasureReadout.tsx";
import type { SpendView } from "./payment-spending.ts";
import type { SpreadView } from "./spread-view.ts";
import { SpreadProof } from "./SpreadProof.tsx";
import { scopeArt, scopesOf, type Scope } from "./instrument-scopes.ts";

export const KINDS: readonly { kind: InstrumentKind; label: string; icon: "people" | "footsteps" | "chat" | "vitals" | "coin"; blurb: string; cityBlurb: string }[] = [
  { kind: "queue", label: "Queue", icon: "people", blurb: "People waiting for service", cityBlurb: "People waiting" },
  { kind: "visits", label: "Visits", icon: "footsteps", blurb: "Arrivals seen while the world plays", cityBlurb: "Arrivals" },
  { kind: "spending", label: "Spending", icon: "coin", blurb: "Settled sales at the counter", cityBlurb: "Settled sales" },
  { kind: "spread", label: "Spread", icon: "chat", blurb: "TV and chat receipts, not attention", cityBlurb: "Residents with a receipt" },
  { kind: "mood", label: "Mood", icon: "chat", blurb: "Average mood of the people there", cityBlurb: "Average mood" },
  { kind: "energy", label: "Energy", icon: "vitals", blurb: "People at low energy, a vital of the session", cityBlurb: "People at low energy" },
  { kind: "symptoms", label: "Symptoms", icon: "vitals", blurb: "Simulated cases, a fictional state", cityBlurb: "Simulated cases" },
];
// What the library lists but this build has no real source for yet: shown, never drawn with made-up lines.
export const UNAVAILABLE: readonly { label: string; blurb: string; icon: "vitals" | "nodes" | "bus" | "people" | "bank" | "chat" | "clock" | "cloud" | "coin" }[] = [
  { label: "Mobility", blurb: "Trip time", icon: "bus" },
  { label: "Social mixing", blurb: "Group contacts", icon: "people" },
  { label: "Wealth", blurb: "Bank balances", icon: "bank" },
  { label: "Policy outcomes", blurb: "Time saved", icon: "clock" },
  { label: "Forecast accuracy", blurb: "Mean error", icon: "cloud" },
];
export const SAMPLINGS: readonly Sampling[] = [5, 1];

export const placesOf = (project: Society): { id: string; name: string }[] =>
  project.teams.filter((team) => team.id !== project.rootGroupId).map((team) => ({ id: team.id, name: team.name }));

export interface FormValue { places: string[]; sampling: Sampling; options: InstrumentOptions }

export interface LibraryProps {
  project: Society;
  placeLabel: string;
  installed: readonly string[];
  readingsFor: (scope: "place" | "city") => PlaceReadings | undefined;
  samplingOf: (kind: InstrumentKind) => Sampling;
  spendingFor: (scope: "place" | "city") => SpendView;
  onPick: (kind: InstrumentKind, scope: "place" | "city") => void;
}

/** The Instrument library: this place's instruments, the whole city's, then what has no data source yet. */
export function Library({ project, placeLabel, installed, readingsFor, samplingOf, spendingFor, onPick }: LibraryProps): React.JSX.Element {
  return (
    <div className="v33-dock-body v33-meas-library">
      <p className="v33-meas-section"><Icon name="bank" /> {placeLabel}</p>
      <div className="v33-meas-tiles">
        {KINDS.map((k) => (
          <button key={k.kind} type="button" className="v33-meas-tile" data-instrument={k.kind} data-scope="place" data-installed={installed.includes(k.kind)} onClick={() => onPick(k.kind, "place")}>
            <Chart series={readingsFor("place")} kind={k.kind} sampling={samplingOf(k.kind)} {...(k.kind === "spending" && { payments: spendingFor("place").series })} label={`${k.label} readings`} />
            <b>{k.label}</b>
            <small>{installed.includes(k.kind) ? "Installed" : "Add"}</small>
          </button>
        ))}
      </div>
      <p className="v33-meas-section"><Icon name="globe" /> Across {project.name}</p>
      <div className="v33-meas-tiles v33-meas-tiles-wide">
        {KINDS.map((k) => (
          <button key={k.kind} type="button" className="v33-meas-tile is-wide" data-instrument={k.kind} data-scope="city" onClick={() => onPick(k.kind, "city")}>
            <Icon name={k.icon} />
            <span className="v33-meas-tile-copy"><b>City {k.label.toLowerCase()}</b><small>{k.cityBlurb}</small></span>
            <Chart series={readingsFor("city")} kind={k.kind} sampling={samplingOf(k.kind)} {...(k.kind === "spending" && { payments: spendingFor("city").series })} label={`${k.label} across the city`} />
          </button>
        ))}
      </div>
      <div className="v33-meas-tiles v33-meas-tiles-soon">
        {UNAVAILABLE.map((u) => (
          <div key={u.label} className="v33-meas-tile is-unavailable" aria-disabled="true" title={u.blurb}>
            <Icon name={u.icon} />
            <b>{u.label}</b>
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
  /** The settled sales of a scope (the places it covers), for the Spending instrument. */
  spendOf: (scope: Scope) => SpendView;
  /** What the run sent by TV and chat to the people the scope covers, for the Spread instrument. */
  spreadOf: (scope: Scope) => SpreadView;
  /** The replay cursor, when the timeline shows the past. */
  asOf?: number | undefined;
  /** The simulated minute of the last tick, which ends the 24 hour window. */
  minute?: number | undefined;
  /** The tick last read: an average of people no longer there is not shown as now. */
  now?: number | undefined;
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
export function InstrumentForm({ project, kind, installed, value, readings, spendOf, spreadOf, asOf, minute, now, onKind, onChange, onSubmit, onRemove }: InstrumentFormProps): React.JSX.Element {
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
        const spend = kind === "spending" ? spendOf(scope) : undefined;
        const spread = kind === "spread" ? spreadOf(scope) : undefined;
        const list = sampledWindow(data && !spend ? seriesOf(data, kind, value.options) : [], value.sampling);
        const last = list.at(-1);
        return (
          <div key={scope.value} className="v33-meas-chart" data-place={scope.value}>
            <p className="v33-meas-chart-head">
              <span className="v33-meas-value">
                {spread ? <SpreadReadout view={spread} /> : spend ? <SpendReadout view={spend} /> : <Readout kind={kind} place={data} now={now} minute={minute} options={value.options} asOf={asOf} />}
              </span>
              <Icon name={k.icon} />
            </p>
            {readings.length > 1 ? <p className="v33-meas-chart-place">{scope.label}</p> : null}
            {spread ? <SpreadProof view={spread} label={scope.label} /> : <>
            <Chart series={data} kind={kind} sampling={value.sampling} options={value.options} {...(spend && { payments: spend.series })} label={`${k.label} readings at ${scope.label}`} large />
            <div className="v33-meas-axis"><span>{spend ? spend.series[0]?.time ?? "" : list[0]?.time ?? ""}</span><span>{spend ? spend.series.at(-1)?.time ?? "" : last?.time ?? ""}</span></div>
            {spend && spend.availability === "measured" ? (
              <ul className="v33-meas-hours" aria-label={`Sales by hour at ${scope.label}`}>
                {spend.hours.map((h) => <li key={h.hour}><span>{String(h.hour % 24).padStart(2, "0")}:00{h.hour >= 24 ? ` day ${Math.floor(h.hour / 24) + 1}` : ""}</span><span>{h.count} {h.count === 1 ? "sale" : "sales"}</span><b>{Math.round(h.amount * 100) / 100} credits</b></li>)}
              </ul>
            ) : null}
            </>}
          </div>
        );
      })}
      {kind === "queue" || kind === "mood" || kind === "energy" || kind === "symptoms" ? (
        <>
          <p className="v33-meas-sample"><span><Icon name="clock" /> Chart sampling</span><b>Readings per {SAMPLE_WINDOW} ticks</b></p>
          <div className="v33-meas-switch" role="group" aria-label="Sampling">
            {SAMPLINGS.map((s) => (
              <button key={s} type="button" aria-pressed={value.sampling === s} onClick={() => onChange({ ...value, sampling: s })}>
                {s === 1 ? "Every tick" : "Every 5 ticks"} · {SAMPLE_WINDOW / s}
              </button>
            ))}
          </div>
        </>
      ) : <p className="v33-meas-sample"><span><Icon name="clock" /> {kind === "spending" ? "Settled sales only, this session" : kind === "spread" ? "Receipts the run recorded, each person once" : "Counts each arrival seen between frames"}</span></p>}
      {kind === "energy" ? (
        <>
          <p className="v33-meas-sample"><span><Icon name="vitals" /> Count people at or below energy</span><b>Each person once</b></p>
          <div className="v33-meas-switch" role="group" aria-label="Energy threshold">
            {HEALTH_THRESHOLDS.map((t) => (
              <button key={t} type="button" aria-pressed={value.options.threshold === t} onClick={() => onChange({ ...value, options: { ...value.options, threshold: t } })}>{t}</button>
            ))}
          </div>
        </>
      ) : null}
      {kind === "symptoms" ? (
        <>
          <p className="v33-meas-sample"><span><Icon name="people" /> Count people with</span><b>Each person once</b></p>
          <div className="v33-meas-switch" role="group" aria-label="Symptoms">
            {CASE_LEVELS.map((l) => (
              <button key={l} type="button" aria-pressed={value.options.level === l} onClick={() => onChange({ ...value, options: { ...value.options, level: l } })}>{l === 1 ? "1 or more" : "2 or more"}</button>
            ))}
          </div>
          <p className="v33-meas-sample"><span><Icon name="footsteps" /> Include last visits to</span></p>
          <div className="v33-meas-switch" role="group" aria-label="Last visits">
            {([false, true] as const).map((t) => (
              <button key={String(t)} type="button" aria-pressed={value.options.transit === t} onClick={() => onChange({ ...value, options: { ...value.options, transit: t } })}>{t ? "Places and transit" : "Places"}</button>
            ))}
          </div>
          <p className="v33-meas-note">Simulated symptoms are fictional states read from the session's vitals ({SYMPTOMS.map((s) => s.label.toLowerCase()).join(", ")}). They are not a disease and not a medical measure. A person counts once, at the place they last visited, and only while {MIN_GROUP} or more people are there.</p>
        </>
      ) : null}
      {kind === "spread" ? <p className="v33-meas-note">A receipt is a presence record: the resident was home while a TV bulletin aired, or at a place after a chat message reached their phone. Reading and watching are not recorded, so a receipt does not show attention. A message waiting on a phone is queued, not counted. Residents the frames do not carry are left out.</p> : null}
      {kind === "spending" ? <p className="v33-meas-note">Only payments the world settled count: a sale at a counter with the buyer's card or cash. Wages, transfers and balances are not sales. A rewind opens a new session and only the current one is counted. Discarding the run to start over clears Spending, like a fresh run.</p> : null}
      {kind === "mood" || kind === "energy" ? <p className="v33-meas-note">Mood and energy are the session's own vitals for each person, not a survey. A place reads only while {MIN_GROUP} or more people are there, so no one person shows.</p> : null}
      <p className="v33-meas-note">Readings, 24 hour figures and counts use every tick; sampling thins only the chart points. Counts start when you press play. Ticks the clock jumps over are not measured and show as a break in the line.</p>
      <div className="v33-dock-foot">
        {installed && onRemove ? <button type="button" className="v33-dock-pill" onClick={onRemove}><span>Remove</span></button> : null}
        <button type="button" className="v33-dock-pill is-accent" data-measure={installed ? "save" : "install"} onClick={onSubmit}>
          <Icon name={installed ? "check" : "plus"} /><span>{installed ? "Save settings" : "Install in this project"}</span>
        </button>
      </div>
    </>
  );
}
