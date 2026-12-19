// V33 Measure panel: installed instruments with real place readings, the instrument library and each instrument's settings.
// The old Measure entries (trends, timeline tracks, events, session activity) stay one press away in the footer.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { Icon } from "@noopolis/ui/react";
import { readout, sampledWindow, sparkPathOf, type InstrumentKind, type PlaceReadingStore, type PlaceReadings, type Sampling } from "./instrument-readings.ts";
import { InstrumentForm, KINDS, placesOf, UNAVAILABLE, type FormValue } from "./MeasureForms.tsx";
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

type View = { id: "readings" } | { id: "library" } | { id: "form"; kind: InstrumentKind };

function SparkSeries({ series, kind, sampling, label }: { series: PlaceReadings | undefined; kind: InstrumentKind | null; sampling: Sampling; label: string }): React.JSX.Element {
  const list = series && kind ? sampledWindow(kind === "queue" ? series.queue : series.visitSeries, sampling) : [];
  const d = sparkPathOf(list, sampling, 120, 36);
  return (
    <svg className="v33-spark" viewBox="0 0 120 36" role="img" aria-label={label} preserveAspectRatio="none">
      {d ? <path d={d} /> : null}
    </svg>
  );
}

const placeName = (project: Society, id: string | undefined): string => project.teams.find((team) => team.id === id)?.name ?? "";

/** The place the instruments read: the selected place, else the busiest one so far, else the first place. */
export function measuredPlace(project: Society, selected: string | null | undefined, store: PlaceReadingStore): string | undefined {
  const places = placesOf(project).map((p) => p.id);
  if (selected && places.includes(selected)) return selected;
  return store.busiest(places) ?? places[0];
}

export function MeasureDock({ project, selected, store, close, press, hasTrends, trendsExpanded, request }: MeasureDockProps): React.JSX.Element {
  const [view, setView] = React.useState<View>({ id: request?.view ?? "readings" });
  React.useEffect(() => {
    if (request) setView({ id: request.view });
  }, [request]);
  const [prefs, setPrefs] = React.useState<InstrumentPrefs>(() => loadPrefs(project.id));
  const [draft, setDraft] = React.useState<FormValue>({ places: [], sampling: 5 });
  const auto = measuredPlace(project, selected, store);
  const validIds = new Set(placesOf(project).map((p) => p.id));
  const placesFor = (kind: InstrumentKind): string[] => {
    const chosen = (prefs.places[kind] ?? []).filter((id) => validIds.has(id));
    return chosen.length ? chosen : auto ? [auto] : [];
  };
  const samplingOf = (kind: InstrumentKind): Sampling => prefs.sampling[kind] ?? 5;
  const installed = KINDS.filter((k) => prefs.installed.includes(k.kind));
  const update = (next: InstrumentPrefs): void => {
    setPrefs(next);
    savePrefs(project.id, next);
  };
  const open = (kind: InstrumentKind): void => {
    setDraft({ places: prefs.places[kind] ?? [], sampling: samplingOf(kind) });
    setView({ id: "form", kind });
  };
  const headline = (kind: InstrumentKind, place: PlaceReadings | undefined): React.ReactNode => {
    const read = readout(place, kind);
    if (!read) return <span className="v33-meas-empty">No readings yet</span>;
    if (kind === "queue") return <><b>{read.value}</b> waiting <small className="v33-meas-peak" data-peak={read.peak}>peak {read.peak}</small></>;
    return <><b>{read.value}</b> visits · {read.people} {read.people === 1 ? "person" : "people"}</>;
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
          <small className="v33-dock-caption">{placeName(project, auto) || "This world"}</small>
          <div className="v33-meas-tiles">
            {KINDS.map((k) => {
              const on = prefs.installed.includes(k.kind);
              return (
                <button key={k.kind} type="button" className="v33-meas-tile" data-instrument={k.kind} data-installed={on} onClick={() => open(k.kind)}>
                  <SparkSeries series={auto ? store.of(auto) : undefined} kind={k.kind} sampling={samplingOf(k.kind)} label={`${k.label} readings`} />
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

  if (view.id === "form") {
    const kind = view.kind;
    const on = prefs.installed.includes(kind);
    const label = KINDS.find((k) => k.kind === kind)?.label ?? "";
    const submit = (): void => {
      update({
        installed: on ? prefs.installed : [...prefs.installed, kind],
        sampling: { ...prefs.sampling, [kind]: draft.sampling },
        places: { ...prefs.places, [kind]: draft.places },
      });
      setView({ id: "readings" });
    };
    const shown = draft.places.length ? draft.places : auto ? [auto] : [];
    return (
      <>
        {header(on ? "Instrument settings" : "Add an instrument", on ? "Installed · Measured readings" : label, () => setView({ id: "readings" }))}
        <div className="v33-dock-body">
          {shown.map((id) => {
            const list = sampledWindow(kind === "queue" ? (store.of(id)?.queue ?? []) : (store.of(id)?.visitSeries ?? []), draft.sampling);
            return (
              <div key={id} className="v33-meas-card" data-place={id}>
                <p className="v33-meas-card-place"><Icon name="bank" /> {placeName(project, id)}</p>
                <p className="v33-meas-value">{headline(kind, store.of(id))}</p>
                <SparkSeries series={store.of(id)} kind={kind} sampling={draft.sampling} label={`${label} readings at ${placeName(project, id)}`} />
                <div className="v33-meas-axis"><span>{list[0]?.time ?? ""}</span><span>{list.at(-1)?.time ?? ""}</span></div>
              </div>
            );
          })}
          <InstrumentForm project={project} kind={kind} installed={on} value={draft} onChange={setDraft} onSubmit={submit}
            onRemove={() => { update({ ...prefs, installed: prefs.installed.filter((id) => id !== kind) }); setView({ id: "readings" }); }} />
        </div>
      </>
    );
  }

  const skipped = store.skipped;
  return (
    <>
      {header("Measure", `${installed.length} installed · Measured readings`)}
      <div className="v33-dock-body">
        {installed.length === 0 && <p className="v33-dock-empty">No instruments installed. Add one from the library.</p>}
        {installed.flatMap((k) => placesFor(k.kind).map((id) => {
          const place = store.of(id);
          return (
            <button key={k.kind + id} type="button" className="v33-meas-card is-button" data-instrument={k.kind} data-place={id} onClick={() => open(k.kind)}>
              <span className="v33-meas-card-head"><span><Icon name={k.icon} /> <b>{k.label}</b> · {placeName(project, id)}</span><small>{sampleLabel(k.kind)} <Icon name="right" /></small></span>
              <span className="v33-meas-card-body"><span className="v33-meas-value">{headline(k.kind, place)}</span>
                <SparkSeries series={place} kind={k.kind} sampling={samplingOf(k.kind)} label={`${k.label} readings at ${placeName(project, id)}`} /></span>
            </button>
          );
        }))}
        {store.tick < 0
          ? <p className="v33-dock-empty">Readings start when the world plays.</p>
          : <p className="v33-meas-note">Counted since {store.since || "the first frame"}{skipped > 0 ? `. ${skipped} ticks the clock jumped over are not measured` : ""}.</p>}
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
