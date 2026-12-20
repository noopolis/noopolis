// Two arms of a What if branch side by side: whether they held the same history up to the moment, the first tick
// they differ at and what differed, and the watched place's counts in the window after the moment. Every figure is
// counted from the arms' recorded events; a count the run does not record is absent, never filled in.
import type { ArmTrace, BranchGoal } from "./branch-trace.ts";

export interface ArmSummary {
  /** The clock minutes the window opens and closes at. */
  fromMinute: number;
  toMinute: number;
  /** Entries at the place in the window, staff and visitors, each arrival counted. */
  entries: number;
  /** Visitors who entered in the window (not staff), each once. */
  visitors: string[];
  /** Each of those visitors' entries in the window, in order, with its tick and clock minute. Count by tick: the clock
   *  minute starts again at midnight. */
  arrivals: { person: string; tick: number; minute: number }[];
  /** Staff present at each quarter hour of the window, as minute and names. */
  staffing: { minute: number; staff: string[] }[];
  /** Staff-minutes worked at the place in the window. */
  staffMinutes: number;
  /** Trips to the place that ended in the window: on time, late, or given up. */
  goals: Record<BranchGoal["outcome"], number>;
  /** The same for every trip in the city. */
  cityGoals: Record<BranchGoal["outcome"], number>;
  /** Trips to the place still under way at the last tick both arms reached. */
  unfinished: number;
  /** Entries counted at each tick of the window, cumulative. */
  series: number[];
}

export interface FirstDifference {
  tick: number;
  minute: number;
  onlyA: string[];
  onlyB: string[];
  /** Named people standing somewhere else in B than in A at that tick. */
  moved: { person: string; a: string; b: string }[];
}

/** How far each arm ran: the comparison holds only when both reached the window's end. `shared` is the ticks of the
 * window both arms reached; every count covers only those, so an arm that ran longer adds nothing the other lacks. */
export interface Coverage { requested: number; a: number; b: number; shared: number; complete: boolean }

export interface BranchComparison {
  at: number;
  window: number;
  coverage: Coverage;
  /** Every tick before the moment had the same digest in both arms. */
  sameHistory: boolean;
  /** The first tick before the moment whose digests differ, when the change reached back. */
  divergedBefore?: number;
  /** The first tick at or after the moment whose digests differ; absent when the arms never differ. */
  first?: FirstDifference;
  identical: boolean;
  a: ArmSummary;
  b: ArmSummary;
  /** Visitors who entered in one arm only, or a different number of times. */
  changed: { person: string; a: number; b: number }[];
}

const QUARTER = 15;

/** One arm's counts over the `window` ticks from `at`; pass the ticks both arms reached. */
export function summarize(trace: ArmTrace, at: number, window: number): ArmSummary {
  const end = at + window;
  const inWindow = trace.arrivals.filter((arrival) => arrival.tick >= at && arrival.tick < end);
  const series: number[] = [];
  let count = 0;
  for (let tick = at; tick < end; tick++) {
    count += inWindow.filter((arrival) => arrival.tick === tick).length;
    series.push(count);
  }
  const minuteAt = (tick: number): number => trace.minutes[tick] ?? NaN;
  const staffing: ArmSummary["staffing"] = [];
  let staffMinutes = 0, lastQuarter = NaN;
  trace.staffOnShift.forEach((staff, index) => {
    const tick = at + index;
    if (tick >= end) return;
    const minute = minuteAt(tick), previous = minuteAt(tick - 1);
    if (Number.isFinite(previous)) staffMinutes += staff.length * Math.max(0, minute - previous);
    const quarter = Math.floor(minute / QUARTER);
    if (quarter !== lastQuarter) { staffing.push({ minute, staff }); lastQuarter = quarter; }
  });
  const outcomes = (list: readonly BranchGoal[]): Record<BranchGoal["outcome"], number> => {
    const out = { met: 0, late: 0, missed: 0 };
    for (const goal of list) if (goal.tick >= at && goal.tick < end) out[goal.outcome]++;
    return out;
  };
  return { fromMinute: minuteAt(at), toMinute: minuteAt(Math.min(end, trace.minutes.length) - 1), entries: inWindow.length, visitors: [...new Set(inWindow.filter((each) => !each.staff).map((each) => each.person))].sort(),
    arrivals: inWindow.filter((each) => !each.staff).map((each) => ({ person: each.person, tick: each.tick, minute: minuteAt(each.tick) })), staffing,
    staffMinutes: Math.round(staffMinutes), goals: outcomes(trace.goals), cityGoals: outcomes(trace.cityGoals),
    unfinished: window > 0 ? trace.enRoute[window - 1]?.length ?? 0 : 0, series };
}

function firstDifference(a: ArmTrace, b: ArmTrace, at: number, end: number): FirstDifference | undefined {
  const length = Math.min(a.digests.length, b.digests.length, end);
  for (let tick = at; tick < length; tick++) {
    if (a.digests[tick] === b.digests[tick]) continue;
    const index = tick - at, linesA = a.lines[index] ?? [], linesB = b.lines[index] ?? [];
    const placesA = a.places[index] ?? {}, placesB = b.places[index] ?? {};
    const moved = Object.keys({ ...placesA, ...placesB }).filter((id) => placesA[id] !== placesB[id])
      .map((person) => ({ person, a: placesA[person] ?? "not in the world", b: placesB[person] ?? "not in the world" }));
    return { tick, minute: a.minutes[tick] ?? NaN, onlyA: linesA.filter((line) => !linesB.includes(line)), onlyB: linesB.filter((line) => !linesA.includes(line)), moved };
  }
  return undefined;
}

export function compareArms(a: ArmTrace, b: ArmTrace, at: number, window: number): BranchComparison {
  let divergedBefore: number | undefined;
  for (let tick = 0; tick < at; tick++) if (a.digests[tick] !== b.digests[tick]) { divergedBefore = tick; break; }
  const requested = at + window, reached = Math.min(a.digests.length, b.digests.length, requested), shared = Math.max(0, reached - at);
  const coverage = { requested, a: a.digests.length, b: b.digests.length, shared, complete: a.digests.length >= requested && b.digests.length >= requested };
  const first = firstDifference(a, b, at, at + shared);
  const summaryA = summarize(a, at, shared), summaryB = summarize(b, at, shared);
  const visits = (trace: ArmTrace): Map<string, number> => {
    const out = new Map<string, number>();
    for (const arrival of trace.arrivals) if (!arrival.staff && arrival.tick >= at && arrival.tick < at + shared) out.set(arrival.person, (out.get(arrival.person) ?? 0) + 1);
    return out;
  };
  const visitsA = visits(a), visitsB = visits(b);
  const changed = [...new Set([...visitsA.keys(), ...visitsB.keys()])].sort()
    .map((person) => ({ person, a: visitsA.get(person) ?? 0, b: visitsB.get(person) ?? 0 })).filter((row) => row.a !== row.b);
  return {
    at, window, coverage, sameHistory: divergedBefore === undefined && a.digests.length >= at && b.digests.length >= at, ...(divergedBefore !== undefined && { divergedBefore }),
    ...(first && { first }), identical: coverage.complete && divergedBefore === undefined && !first && a.digests.length === b.digests.length,
    a: summaryA, b: summaryB, changed,
  };
}
