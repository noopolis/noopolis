// V33 Measure panel: installed instruments with real place readings, the instrument library and each instrument's settings.
// The old Measure entries (trends, timeline tracks, events, session activity) stay one press away in the footer.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { Icon } from "@noopolis/ui/react";
import { sampledWindow, sparkPath, SAMPLE_WINDOW, type InstrumentKind, type PlaceReadingStore, type Sampling } from "./instrument-readings.ts";
import { OPEN_SYSTEMS_EVENT } from "./systems-panel-model.ts";
import { loadPrefs, savePrefs, type InstrumentPrefs } from "./use-instrument-readings.ts";

export interface MeasureDockProps {
  project: Society;
  selected: string | null | undefined;
  store: PlaceReadingStore;
  close: () => void;
  /** Presses a control of the world pane, as the old Measure entries did. */
  press: (selector: string) => void;
  hasTrends: boolean;
  trendsExpanded: boolean;
  request?: MeasureRequest | null;
}

/** Window event other panels send to open the Measure tool: `detail.view` is "library" or "readings". */
export const OPEN_MEASURE_EVENT = "noopolis:open-measure";
export type MeasureRequest = { view: "library" | "readings"; nonce: number };

type View = { id: "readings" } | { id: "library" } | { id: "settings"; kind: InstrumentKind };

const KINDS: readonly { kind: InstrumentKind; label: string; icon: "people" | "footsteps"; blurb: string; unit: string }[] = [
  { kind: "queue", label: "Queue", icon: "people", blurb: "People waiting for service", unit: "waiting" },
  { kind: "visits", label: "Visits", icon: "footsteps", blurb: "Arrivals seen while the world plays", unit: "visits" },
];
// What the library lists but this build has no real source for yet: shown, never faked.
const UNAVAILABLE: readonly { label: string; blurb: string }[] = [
  { label: "Epidemiology", blurb: "New cases" },
  { label: "Information spread", blurb: "People reached" },
  { label: "Mobility", blurb: "Trip time" },
  { label: "Social mixing", blurb: "Group contacts" },
  { label: "Wealth", blurb: "Bank balances" },
  { label: "Mood", blurb: "Stress level" },
  { label: "Policy outcomes", blurb: "Time saved" },
  { label: "Forecast accuracy", blurb: "Mean error" },
];
const SAMPLINGS: readonly Sampling[] = [5, 1];

function Spark({ values, label }: { values: readonly number[]; label: string }): React.JSX.Element {
  const d = sparkPath(values, 120, 36);
  return (
    <svg className="v33-spark" viewBox="0 0 120 36" role="img" aria-label={label} preserveAspectRatio="none">
      {d ? <path d={d} /> : null}
    </svg>
  );
}

const placeName = (project: Society, id: string | undefined): string => project.teams.find((team) => team.id === id)?.name ?? "";

/** The place the instruments read: the selected place, else the busiest one so far, else the first place. */
export function measuredPlace(project: Society, selected: string | null | undefined, store: PlaceReadingStore): string | undefined {
  const places = project.teams.filter((team) => team.id !== project.rootGroupId).map((team) => team.id);
  if (selected && places.includes(selected)) return selected;
  return store.busiest(places) ?? places[0];
}

export function MeasureDock({ project, selected, store, close, press, hasTrends, trendsExpanded, request }: MeasureDockProps): React.JSX.Element {
  const [view, setView] = React.useState<View>({ id: request?.view ?? "readings" });
  React.useEffect(() => {
    if (request) setView({ id: request.view });
  }, [request]);
  const [prefs, setPrefs] = React.useState<InstrumentPrefs>(() => loadPrefs(project.id));
  const [draft, setDraft] = React.useState<Sampling>(5);
  const placeId = measuredPlace(project, selected, store);
  const readings = placeId ? store.of(placeId) : undefined;
  const name = placeName(project, placeId);
  const installed = KINDS.filter((k) => prefs.installed.includes(k.kind));
  const update = (next: InstrumentPrefs): void => {
    setPrefs(next);
    savePrefs(project.id, next);
  };
  const samplingOf = (kind: InstrumentKind): Sampling => prefs.sampling[kind] ?? 5;
  const series = (kind: InstrumentKind): number[] =>
    sampledWindow(kind === "queue" ? (readings?.queue ?? []) : (readings?.visitSeries ?? []), samplingOf(kind)).map((r) => r.value);
  const headline = (kind: InstrumentKind): React.ReactNode => {
    if (!readings) return <span className="v33-meas-empty">No readings yet</span>;
    if (kind === "queue") return <><b>{readings.queue.at(-1)?.value ?? 0}</b> waiting</>;
    return <><b>{readings.visits}</b> visits · {readings.people.size} {readings.people.size === 1 ? "person" : "people"}</>;
  };
  const sampleLabel = (kind: InstrumentKind): string => (kind === "queue" ? (samplingOf(kind) === 1 ? "Every tick" : "Every 5 ticks") : "Each arrival");

  const header = (title: string, subtitle: string, back?: () => void): React.JSX.Element => (
    <header className="v33-dock-head">
      {back && (
        <button type="button" className="v33-dock-close" aria-label="Back to Measure" onClick={back}>
          <Icon name="left" />
        </button>
      )}
      <div className="v33-dock-titles"><strong>{title}</strong><small>{subtitle}</small></div>
      <button type="button" className="v33-dock-close" aria-label="Close Measure" onClick={close}><Icon name="x" /></button>
    </header>
  );

  if (view.id === "library") {
    return (
      <>
        {header("Instrument library", "Select a preview to configure", () => setView({ id: "readings" }))}
        <div className="v33-dock-body">
          <small className="v33-dock-caption">{name || "This world"}</small>
          <div className="v33-meas-tiles">
            {KINDS.map((k) => {
              const on = prefs.installed.includes(k.kind);
              return (
                <button key={k.kind} type="button" className="v33-meas-tile" data-instrument={k.kind} data-installed={on}
                  onClick={() => (on ? (setDraft(samplingOf(k.kind)), setView({ id: "settings", kind: k.kind })) : update({ ...prefs, installed: [...prefs.installed, k.kind] }))}>
                  <Spark values={series(k.kind)} label={`${k.label} readings`} />
                  <b>{k.label}</b>
                  <small>{on ? "Installed" : "Add"}</small>
                </button>
              );
            })}
          </div>
          <small className="v33-dock-caption">Needs a data source this world does not record yet</small>
          <div className="v33-meas-tiles v33-meas-tiles-wide">
            {UNAVAILABLE.map((u) => (
              <div key={u.label} className="v33-meas-tile is-unavailable" aria-disabled="true">
                <b>{u.label}</b>
                <small>{u.blurb}</small>
              </div>
            ))}
          </div>
        </div>
      </>
    );
  }

  if (view.id === "settings") {
    const k = KINDS.find((entry) => entry.kind === view.kind) ?? KINDS[0]!;
    const times = sampledWindow(k.kind === "queue" ? (readings?.queue ?? []) : (readings?.visitSeries ?? []), draft);
    return (
      <>
        {header("Instrument settings", "Installed · Measured readings", () => setView({ id: "readings" }))}
        <div className="v33-dock-body">
          <div className="v33-meas-switch" role="group" aria-label="Installed instruments">
            {KINDS.map((entry) => (
              <button key={entry.kind} type="button" aria-pressed={entry.kind === k.kind} onClick={() => (setDraft(samplingOf(entry.kind)), setView({ id: "settings", kind: entry.kind }))}>{entry.label}</button>
            ))}
          </div>
          <div className="v33-meas-place"><Icon name="bank" /><span><b>{name || "No place yet"}</b><small>{k.blurb}</small></span></div>
          <div className="v33-meas-card">
            <p className="v33-meas-value">{headline(k.kind)}</p>
            <Spark values={sampledWindow(k.kind === "queue" ? (readings?.queue ?? []) : (readings?.visitSeries ?? []), draft).map((r) => r.value)} label={`${k.label} readings`} />
            <div className="v33-meas-axis"><span>{times[0]?.time ?? ""}</span><span>{times.at(-1)?.time ?? ""}</span></div>
          </div>
          {k.kind === "queue" ? (
            <>
              <p className="v33-meas-row"><span>Readings per {SAMPLE_WINDOW} ticks</span></p>
              <div className="v33-meas-switch" role="group" aria-label="Sampling">
                {SAMPLINGS.map((s) => (
                  <button key={s} type="button" aria-pressed={draft === s} onClick={() => setDraft(s)}>
                    {s === 1 ? "Every tick" : "Every 5 ticks"} · {SAMPLE_WINDOW / s}
                  </button>
                ))}
              </div>
            </>
          ) : <p className="v33-meas-row"><span>Counts each arrival as it happens</span></p>}
          <div className="v33-dock-foot">
            <button type="button" className="v33-dock-pill" onClick={() => { update({ ...prefs, installed: prefs.installed.filter((id) => id !== k.kind) }); setView({ id: "readings" }); }}>
              <span>Remove</span>
            </button>
            <button type="button" className="v33-dock-pill is-accent" data-measure="save"
              onClick={() => { update({ ...prefs, sampling: { ...prefs.sampling, [k.kind]: draft } }); setView({ id: "readings" }); }}>
              <Icon name="check" /><span>Save settings</span>
            </button>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      {header("Measure", `${installed.length} installed · Measured readings`)}
      <div className="v33-dock-body">
        {name && <small className="v33-dock-caption v33-meas-place-name"><Icon name="bank" /> {name}</small>}
        {installed.length === 0 && <p className="v33-dock-empty">No instruments installed. Add one from the library.</p>}
        {installed.map((k) => (
          <button key={k.kind} type="button" className="v33-meas-card is-button" data-instrument={k.kind}
            onClick={() => (setDraft(samplingOf(k.kind)), setView({ id: "settings", kind: k.kind }))}>
            <span className="v33-meas-card-head"><span><Icon name={k.icon} /> <b>{k.label}</b></span><small>{sampleLabel(k.kind)} <Icon name="right" /></small></span>
            <span className="v33-meas-card-body"><span className="v33-meas-value">{headline(k.kind)}</span><Spark values={series(k.kind)} label={`${k.label} readings`} /></span>
          </button>
        ))}
        {!readings && <p className="v33-dock-empty">Readings start when the world plays.</p>}
        <div className="v33-meas-more">
          {hasTrends && <button type="button" className="v33-dock-pill" aria-pressed={trendsExpanded} onClick={() => { close(); press(".world-kpis-expand"); }}><Icon name="vitals" /><span>{trendsExpanded ? "Hide live trends" : "Live trends"}</span></button>}
          <button type="button" className="v33-dock-pill" onClick={() => { close(); press(".live-timeline-toggle"); }}><Icon name="timeline" /><span>Timeline tracks</span></button>
          <button type="button" className="v33-dock-pill" onClick={() => { close(); press(".live-events"); }}><Icon name="alert" /><span>Events console</span></button>
          <button type="button" className="v33-dock-pill" onClick={() => { close(); press(".live-clock"); }}><Icon name="clock" /><span>Session activity</span></button>
        </div>
        <div className="v33-dock-foot">
          <button type="button" className="v33-dock-pill" data-measure="systems" onClick={() => { close(); window.dispatchEvent(new Event(OPEN_SYSTEMS_EVENT)); }}>
            <Icon name="layers" /><span>Systems</span>
          </button>
          <button type="button" className="v33-dock-pill is-accent" data-measure="add" onClick={() => setView({ id: "library" })}>
            <Icon name="plus" /><span>Add instrument</span>
          </button>
        </div>
      </div>
    </>
  );
}
