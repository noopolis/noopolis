// V33 Measure panel: installed instruments with real place readings, the instrument library and each instrument's settings.
// The old Measure entries (trends, timeline tracks, events, session activity) stay one press away in the footer.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { Icon } from "@noopolis/ui/react";
import { placeAsOf, type InstrumentKind, type PlaceReadingStore, type Sampling } from "../shared/index.ts";
import { Chart } from "./MeasureCharts.tsx";
import { Readout, SpendReadout, SpreadReadout } from "./MeasureReadout.tsx";
import type { SpendView } from "../shared/index.ts";
import { useReplayCursor } from "./use-replay-cursor.ts";
import { useSpending } from "./use-spending.ts";
import { useTransmissions } from "../shared/index.ts";
import { eventsUpTo, spreadView, type SpreadView } from "../shared/index.ts";
import { InstrumentForm, KINDS, Library, placesOf, type FormValue } from "./MeasureForms.tsx";
import { CITY_SCOPE, resolveScopes, scopeReadings, scopesOf } from "../shared/index.ts";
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
  /** Tells the dock whether the library or settings sheet is showing, which docks to the right of the world. */
  onSide?: (side: boolean) => void;
}

/** Window event other panels send to open the Measure tool: `detail.view` is "library" or "readings". */
export const OPEN_MEASURE_EVENT = "noopolis:open-measure";
export type MeasureRequest = { view: "library" | "readings"; nonce: number };

type View = { id: "readings" } | { id: "library" } | { id: "form"; kind: InstrumentKind };

const placeName = (project: Society, id: string | undefined): string => project.teams.find((team) => team.id === id)?.name ?? "";

/** The place the instruments read: the selected place, else the busiest one so far, else the first place. */
export function measuredPlace(project: Society, selected: string | null | undefined, store: PlaceReadingStore): string | undefined {
  const places = placesOf(project).map((p) => p.id);
  if (selected && places.includes(selected)) return selected;
  return store.busiest(places) ?? places[0];
}

export function MeasureDock({ project, selected, store, close, press, hasTrends, trendsExpanded, request, onSide }: MeasureDockProps): React.JSX.Element {
  const [view, setView] = React.useState<View>({ id: request?.view ?? "readings" });
  React.useEffect(() => {
    if (request) setView({ id: request.view });
  }, [request]);
  React.useEffect(() => {
    onSide?.(view.id !== "readings");
    return () => onSide?.(false);
  }, [view.id, onSide]);
  const [prefs, setPrefs] = React.useState<InstrumentPrefs>(() => loadPrefs(project.id));
  const cursor = useReplayCursor(project.id);
  const spend = useSpending(project.id, true, store);
  const spendOf = (scope: { kind: string; ids: string[] }): SpendView => spend.ledger.view(scope.kind === "city" ? undefined : scope.ids);
  const { events, messages, provisional } = useTransmissions(project.id);
  // Only posts the network had accepted by the selected tick count, each with its own tick, author, words and, when known, bulletin.
  const accepted = React.useMemo(() => (messages ? new Map(messages.flatMap((m) => (m.status === "delivered" && m.from !== undefined && m.text !== undefined && m.tick !== undefined && (cursor === undefined || m.tick <= cursor) ? [[m.id, { from: m.from, text: m.text, tick: m.tick, ...(m.origin !== undefined && { origin: m.origin }) }] as const] : []))) : undefined), [messages, cursor]);
  // While the timeline shows the past, only the events the recording holds up to that tick are read: never the live ledger ahead of it.
  const shown = eventsUpTo(events, cursor);
  const spreadOf = (scope: { kind: string; ids: string[] }): SpreadView => ({ ...spreadView(shown as never, store.tracked, scope.kind === "city" ? undefined : scope.ids, accepted), provisional: provisional === true });
  const [draft, setDraft] = React.useState<FormValue>({ places: [], sampling: 5, options: prefs.options });
  const auto = measuredPlace(project, selected, store);
  const scopes = scopesOf(project);
  const validValues = new Set(scopes.map((s) => s.value));
  const valuesFor = (chosen: readonly string[]): string[] => {
    const kept = chosen.filter((id) => validValues.has(id));
    return kept.length ? kept : auto ? [auto] : [];
  };
  const samplingOf = (kind: InstrumentKind): Sampling => prefs.sampling[kind] ?? 5;
  const installed = KINDS.filter((k) => prefs.installed.includes(k.kind));
  const update = (next: InstrumentPrefs): void => {
    setPrefs(next);
    savePrefs(project.id, next);
  };
  const open = (kind: InstrumentKind, places: readonly string[] = prefs.places[kind] ?? []): void => {
    setDraft({ places: [...places], sampling: samplingOf(kind), options: prefs.options });
    setView({ id: "form", kind });
  };
  const sampleLabel = (kind: InstrumentKind): string => (kind === "visits" ? "Each arrival" : samplingOf(kind) === 1 ? "Every tick" : "Every 5 ticks");

  const header = (title: string, subtitle: string, back?: () => void): React.JSX.Element => (
    <header className="v33-dock-head">
      {back && (
        <button type="button" className="v33-dock-close v33-dock-back" aria-label="Back to Measure" onClick={back}>
          <Icon name="left" />
        </button>
      )}
      <div className="v33-dock-titles"><strong>{title}</strong><small>{subtitle}</small></div>
      <button type="button" className="v33-dock-close" aria-label="Close Measure" onClick={close}><Icon name="x" /></button>
    </header>
  );

  const cityScope = scopes[0]!;
  if (view.id === "library") {
    const here = valuesFor([])[0];
    return (
      <>
        {header("Instrument library", "Select a preview to configure", () => setView({ id: "readings" }))}
        <Library project={project} placeLabel={placeName(project, here) || project.name} installed={prefs.installed}
          readingsFor={(scope) => (scope === "city" ? scopeReadings(store, cityScope) : here ? store.of(here) : undefined)}
          samplingOf={samplingOf} spendingFor={(scope) => spendOf(scope === "city" ? cityScope : { kind: "place", ids: here ? [here] : [] })} onPick={(kind, scope) => open(kind, scope === "city" ? [CITY_SCOPE] : [])} />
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
        options: draft.options,
      });
      setView({ id: "readings" });
    };
    const shown = resolveScopes(project, valuesFor(draft.places)).map((scope) => ({ scope, data: placeAsOf(scopeReadings(store, scope), cursor) }));
    return (
      <>
        {header(on ? "Instrument settings" : "Add an instrument", on ? "Installed · Measured readings" : label, () => setView({ id: "readings" }))}
        <div className="v33-dock-body v33-meas-settings">
          <InstrumentForm project={project} kind={kind} installed={on} value={draft} readings={shown} spendOf={spendOf} spreadOf={spreadOf} asOf={cursor} minute={store.minute} now={cursor ?? store.tick} onKind={(next) => open(next)}
            onChange={setDraft} onSubmit={submit}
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
        {installed.flatMap((k) => resolveScopes(project, valuesFor(prefs.places[k.kind] ?? [])).map((scope) => {
          const place = placeAsOf(scopeReadings(store, scope), cursor);
          return (
            <button key={k.kind + scope.value} type="button" className="v33-meas-card is-button" data-instrument={k.kind} data-place={scope.value} onClick={() => open(k.kind)}>
              <span className="v33-meas-card-head"><span><Icon name={k.icon} /> <b>{k.label}</b> · {scope.label}</span><small>{sampleLabel(k.kind)} <Icon name="right" /></small></span>
              <span className="v33-meas-card-body"><span className="v33-meas-value">{k.kind === "spread" ? <SpreadReadout view={spreadOf(scope)} /> : k.kind === "spending" ? <SpendReadout view={spendOf(scope)} /> : <Readout kind={k.kind} place={place} now={cursor ?? store.tick} minute={store.minute} options={prefs.options} asOf={cursor} />}</span>
                <Chart series={place} kind={k.kind} sampling={samplingOf(k.kind)} options={prefs.options} {...(k.kind === "spending" && { payments: spendOf(scope).series })} label={`${k.label} readings at ${scope.label}`} /></span>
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
