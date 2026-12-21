// The moment under the pointer on the playback bar's waveform: its time of day, as the waveform's playhead reads the
// day, and what the timeline recorded around it. Only recorded data shows; a moment with no samples says so.
import { BUCKET_MINUTES, DAY_MINUTES, wrapMinute } from "./timeline-metrics.ts";
import type { TimelineEventMark, TimelineSnapshot } from "./timeline-history.ts";

export interface WhatIfMoment {
  /** Minute of the day, 0 to 1439. */
  minute: number;
  /** Where along the waveform, 0 to 1. */
  fraction: number;
  /** Behind the clock: the recording can replay it. Ahead: the live clock jumps there. */
  past: boolean;
  /** People and vehicles about at that moment, when the timeline sampled it. */
  people?: number | undefined;
  vehicles?: number | undefined;
  /** Recorded events within a few minutes of it, nearest first. */
  events: readonly TimelineEventMark[];
}

/** How far a step of the arrow keys moves the moment. */
export const MOMENT_STEP_MINUTES = 15;
const NEAR = BUCKET_MINUTES * 2;

const gap = (a: number, b: number): number => {
  const d = Math.abs(wrapMinute(a) - wrapMinute(b));
  return Math.min(d, DAY_MINUTES - d);
};

/** The fraction of the waveform the clock stands at, as the bar draws its playhead. */
export function playheadFraction(snapshot: TimelineSnapshot): number {
  return wrapMinute(snapshot.currentMinute) / DAY_MINUTES;
}

/** The moment at `fraction` of the day, or null before the timeline has any sample to show. */
export function momentAt(snapshot: TimelineSnapshot | undefined, fraction: number): WhatIfMoment | null {
  if (!snapshot || !snapshot.buckets.length) return null;
  const at = Math.max(0, Math.min(1, fraction));
  const minute = Math.min(DAY_MINUTES - 1, Math.round(at * DAY_MINUTES));
  const current = wrapMinute(snapshot.currentMinute), start = wrapMinute(snapshot.startMinute);
  // Past the first day the scale holds the last 24 hours, so every moment is behind the clock.
  const past = snapshot.day > 1 || (minute >= start && minute <= current);
  let bucket = snapshot.buckets[0], best = Infinity;
  for (const each of snapshot.buckets) {
    const d = gap(each.minute, minute);
    if (d < best) { best = d; bucket = each; }
  }
  const sampled = bucket && best <= NEAR ? bucket : undefined;
  const events = snapshot.events
    .filter((mark) => gap(mark.minute, minute) <= NEAR * 2)
    .sort((a, b) => gap(a.minute, minute) - gap(b.minute, minute))
    .slice(0, 2);
  return {
    minute, fraction: at, past, events,
    people: sampled?.people.total, vehicles: sampled ? sampled.vehicles.total : undefined,
  };
}

/** One line of what the timeline knows about the moment. */
export function momentSummary(moment: WhatIfMoment): string {
  if (moment.people === undefined) return moment.past ? "No sample recorded here" : "Not played yet";
  const vehicles = moment.vehicles ? " · " + moment.vehicles + (moment.vehicles === 1 ? " vehicle" : " vehicles") : "";
  return moment.people + (moment.people === 1 ? " person" : " people") + " moving" + vehicles;
}
