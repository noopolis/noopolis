// The one line an instrument reads now, for cards and settings: a real value in its unit, or why there is none.
import * as React from "react";
import { MIN_GROUP, type HealthThreshold } from "./instrument-vitals.ts";
import { readout, seriesOf, windowAverage, type InstrumentKind, type PlaceReadings } from "./instrument-readings.ts";

/** Why an instrument has no reading: zero is a reading, so this is only for nothing measured. */
export function emptyReason(kind: InstrumentKind, place: PlaceReadings | undefined, threshold: HealthThreshold = 44): string {
  if ((kind === "mood" || kind === "health") && place && place.hidden > 0 && seriesOf(place, kind, threshold).length === 0) return `Shown for ${MIN_GROUP} or more people`;
  if ((kind === "mood" || kind === "health") && place && seriesOf(place, kind, threshold).length > 0) return "Nobody there now";
  return "No readings yet";
}

export interface ReadoutProps {
  kind: InstrumentKind;
  place: PlaceReadings | undefined;
  /** The tick last read: an average of people no longer there is not shown as now. */
  now?: number | undefined;
  tickMinutes?: number | undefined;
  threshold?: HealthThreshold | undefined;
}

export function Readout({ kind, place, now, tickMinutes, threshold = 44 }: ReadoutProps): React.JSX.Element {
  const read = readout(place, kind, now, threshold);
  if (!read || !place) return <span className="v33-meas-empty">{emptyReason(kind, place, threshold)}</span>;
  if (kind === "queue") return <><b>{read.value}</b> waiting <small className="v33-meas-peak" data-peak={read.peak}>peak {read.peak}</small></>;
  if (kind === "mood") {
    const day = windowAverage(place.mood, tickMinutes);
    return <><b>{Math.round(read.value)}</b> mood{day ? <small className="v33-meas-window" data-window-samples={day.samples}> · 24 h average {Math.round(day.value)} over {day.samples} person readings · {read.people} {read.people === 1 ? "person" : "people"}</small> : null}</>;
  }
  if (kind === "health") return <><b>{read.value}</b> of {read.of} at or below {threshold} energy<small className="v33-meas-window"> · {read.people} {read.people === 1 ? "person" : "people"} so far</small></>;
  return <><b>{read.value}</b> visits · {read.people} {read.people === 1 ? "person" : "people"}</>;
}
