// The one line an instrument reads now, for cards and settings: a real value in its unit, or why there is none.
import * as React from "react";
import { DEFAULT_OPTIONS, MIN_GROUP, type InstrumentOptions } from "../shared/index.ts";
import type { SpendView } from "../shared/index.ts";
import { STRESS_MODEL, stressOf } from "../shared/index.ts";
import type { SpreadView } from "../shared/index.ts";
import { readout, seriesOf, type InstrumentKind, type PlaceReadings } from "../shared/index.ts";

/** Why an instrument has no reading: zero is a reading, so this is only for nothing measured. */
export function emptyReason(kind: InstrumentKind, place: PlaceReadings | undefined, o: InstrumentOptions = DEFAULT_OPTIONS): string {
  if (kind !== "mood" && kind !== "energy" && kind !== "symptoms") return "No readings yet";
  if (!place || place.present.tick < 0) return "No readings yet";
  if (place.present.people === 0 && seriesOf(place, kind, o).length > 0) return "Nobody there now";
  if (place.present.people > 0 && place.present.people < MIN_GROUP) return `Fewer than ${MIN_GROUP} people with readings`;
  if (place.hidden > 0 && seriesOf(place, kind, o).length === 0) return `Shown for ${MIN_GROUP} or more people`;
  return "No readings yet";
}

export interface ReadoutProps {
  kind: InstrumentKind;
  place: PlaceReadings | undefined;
  /** The tick last read: an average of people no longer there is not shown as now. */
  now?: number | undefined;
  /** The simulated minute of that tick, which ends the 24 hour window. */
  minute?: number | undefined;
  options?: InstrumentOptions | undefined;
  /** A timeline replay's tick: reports filed after it are not shown. */
  asOf?: number | undefined;
}

export function Readout({ kind, place, now, minute, options = DEFAULT_OPTIONS, asOf }: ReadoutProps): React.JSX.Element {
  const read = readout(place, kind, now, options);
  if (!read || !place) return <span className="v33-meas-empty">{emptyReason(kind, place, options)}</span>;
  if (kind === "queue") return <><b>{read.value}</b> waiting <small className="v33-meas-peak" data-peak={read.peak}>peak {read.peak}</small></>;
  const people = (n: number): string => `${n} ${n === 1 ? "person" : "people"}`;
  const win = place.window;
  if (kind === "mood") {
    const day = minute === undefined ? null : win.stats(minute);
    const who = minute === undefined ? 0 : win.distinct(minute).size;
    return <><b>{Math.round(read.value)}</b> mood{day ? <small className="v33-meas-window" data-window-samples={day.samples} data-window-partial={day.partial ? "true" : "false"}> · 24 h average {Math.round(day.value)} over {day.samples} person readings · {people(who)} in 24 h{day.resolution > 1 ? ` · merged to ${day.resolution} ticks` : ""}{day.partial ? " · partial: part of the last 24 h was not read" : ""}</small> : null}<StressNote place={place} asOf={asOf} /></>;
  }
  if (kind === "symptoms") return <><b>{read.value}</b> new simulated {read.value === 1 ? "case" : "cases"}<small className="v33-meas-window"> · since counting began · {options.level === 1 ? "1 or more" : "2 or more"} symptoms · {options.transit ? "places and transit" : "places"}</small></>;
  if (kind === "energy") {
    const held = minute !== undefined && win.stats(minute) !== null;
    const low = held ? win.distinctLow(options.threshold, minute).size : null;
    const who = held ? win.distinct(minute).size : 0;
    return <><b>{read.value}</b> of {read.of} at or below {options.threshold} energy<small className="v33-meas-window">{low === null ? "" : ` · ${low} of ${people(who)} in 24 h`}</small></>;
  }
  return <><b>{read.value}</b> visits · {read.people} {read.people === 1 ? "person" : "people"}</>;
}

const creditsOf = (n: number): string => (Math.round(n * 100) / 100).toLocaleString("en", { maximumFractionDigits: 2 });

/** The simulated daily stress report beside Mood: labelled as a model, hidden below two reports, absent when none was filed. */
export function StressNote({ place, asOf }: { place: PlaceReadings; asOf?: number | undefined }): React.JSX.Element | null {
  const { read, hidden } = stressOf(place.stress, asOf);
  if (read) return <small className="v33-meas-window" data-stress={read.value.toFixed(1)}> · simulated stress {read.value.toFixed(1)} of 10 from {read.reports} evening reports, day {read.day + 1} ({STRESS_MODEL})</small>;
  return hidden ? <small className="v33-meas-window"> · simulated stress hidden: fewer than {MIN_GROUP} reports</small> : null;
}

/** Spread now: tracked residents with a receipt event (a TV on at home, a chat read), never attention. */
export function SpreadReadout({ view }: { view: SpreadView }): React.JSX.Element {
  if (view.availability === "none") return <span className="v33-meas-empty">No bulletin sent yet</span>;
  const sent = view.rows.length, exposed = view.rows.reduce((n, r) => n + r.exposed.length, 0), tracked = view.rows.reduce((n, r) => n + r.tracked, 0);
  return <><b>{view.residents}</b> {view.residents === 1 ? "resident" : "residents"} with a receipt<small className="v33-meas-window"> · {exposed} of {tracked} tracked, {sent} {sent === 1 ? "bulletin" : "bulletins"}{view.provisional ? " · provisional, still counting" : ""}</small></>;
}

/** Spending now: settled sales this session, or why there is no figure (no run, or no Banking), never a zero for those. */
export function SpendReadout({ view }: { view: SpendView }): React.JSX.Element {
  if (view.availability === "no-run") return <span className="v33-meas-empty">Play a run to see sales</span>;
  if (view.availability === "no-banking") return <span className="v33-meas-empty">Banking is not installed</span>;
  const lastHour = view.hours.at(-1);
  return <><b>{creditsOf(view.amount)}</b> credits · {view.count} {view.count === 1 ? "sale" : "sales"}<small className="v33-meas-window"> · session {view.session ?? 0}{view.count === 0 ? " · no sale settled yet" : lastHour ? ` · latest hour ${creditsOf(lastHour.amount)}` : ""}</small></>;
}
