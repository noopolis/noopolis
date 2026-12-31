import { groceryPoint, groceryWalk } from "../bundles/grocery-floor.ts";
import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, StateEvent } from "./behavior-types.ts";

/** An explicit departure needs its own arrival. The first later pickup
 * cannot prove when the shopper reached the shelf. An elapsed duration
 * establishes a time, never a physical trajectory between observations. */
export function aisleTrips(trace: BehaviorTrace) {
  const paths = new Map<string, StateEvent[]>(), rows = [];
  const step = trace.simSecondsPerTick, end = traceStart(trace) + trace.durationSec;
  for (const event of trace.state) {
    if (event.seq === undefined || !["arrive", "spot", "go", "sleep", "wake-up"].includes(event.kind)) continue;
    const path = paths.get(event.agent) ?? [];
    path.push(event);
    paths.set(event.agent, path);
  }
  const cuts = trace.sessionStarts ?? [];
  for (const [agent, path] of paths) for (const [i, start] of path.entries()) {
    const { seq, place, t: earlier, aisleTo: to } = start;
    if (seq === undefined || !to || start.kind !== "spot") continue;
    const before = path[i - 1], next = path[i + 1];
    const reset = cuts.find(n => n > seq);
    const stop = reset !== undefined && reset <= (next?.seq ?? Infinity) ? undefined : next;
    const from = before && before.place === place && (before.kind === "arrive" || before.kind === "spot") && !before.aisleTo
      && !cuts.some(n => n <= seq && n > (before.seq ?? 0)) ? before.spot : "";
    const a = groceryPoint(from), b = groceryPoint(to);
    const referenceSec = a && b ? groceryWalk(a, b).seconds : null;
    const announcedSec = start.aisleSec ?? null;
    const durationConflict = referenceSec !== null && announcedSec !== null && referenceSec !== announcedSec;
    // Enforce the advertised duration and also flag a shorter advertised
    // duration than the floor permits. Do not round distances down.
    const expected = Math.max(referenceSec ?? 0, announcedSec ?? 0);
    const arrival = stop?.kind === "spot" && !stop.aisleTo && stop.place === place && stop.spot === to ? stop : undefined;
    const frameSec = step && expected && start.recordedTick !== undefined ? Math.ceil(expected / step) * step : null;
    const elapsedSec = step && start.recordedTick !== undefined && arrival?.recordedTick !== undefined
      ? (arrival.recordedTick - start.recordedTick) * step : null;
    const status = stop && !arrival ? "interrupted" : !stop && reset !== undefined ? "cut short"
      : frameSec === null ? "unknown" : !stop ? earlier + frameSec < end ? "missing" : "cut short"
      : elapsedSec === null ? "unknown" : elapsedSec < frameSec ? "early" : elapsedSec > frameSec ? "late" : "on time";
    rows.push({ agent, seq, earlier, t: stop?.t ?? (status === "missing" ? earlier + (frameSec ?? 0) : earlier),
      place, from, to, arrivalSeq: arrival?.seq ?? null, referenceSec, announcedSec, durationConflict, elapsedSec, frameSec, status });
  }
  rows.sort((a, b) => a.seq - b.seq);
  const arrivals = new Set(rows.map(r => r.arrivalSeq));
  const withoutDuration = trace.state.filter(x => x.kind === "spot" && !x.initial && !x.travelSec && !x.aisleSec
    && (x.seq === undefined || !arrivals.has(x.seq))).length;
  return { rows, withoutDuration };
}
