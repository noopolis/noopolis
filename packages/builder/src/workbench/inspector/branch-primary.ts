// What a What if compares first (Design-Board v33 whatifmeasure, draftaaa): the instruments picked, one primary
// outcome and the clock span it is counted over, inside the ticks both arms reached. Every count reads the arm's own
// record: entries from its door count, stops from the visits that began, spending from the sales it settled, passers-by
// from who walked by its door on foot without going in.
import { passersBy, type BranchTrial } from "../../simulation/live/index.ts";

export const MEASURES = ["entries", "visits", "spending", "passers", "mood"] as const;
export type Measure = (typeof MEASURES)[number];
export const PRIMARIES = ["entries", "visits", "spending", "passers"] as const;
export type Primary = (typeof PRIMARIES)[number];
export const SPANS = ["all", "first30", "first60", "last60"] as const;
export type Span = (typeof SPANS)[number];

export const MEASURE_NAMES: Record<Measure, string> = { entries: "Entries", visits: "Stops", spending: "Spending", passers: "Passers-by", mood: "Mood" };

/** The outcome counted first: the one asked for while its instrument is picked, else the first picked one that can be;
 *  none when only Mood is picked. A saved choice whose instrument was turned off never counts. */
export const primaryOf = (measures: readonly string[], asked: Primary, money: boolean): Primary | undefined => {
  const can = (p: Primary): boolean => measures.includes(p) && (p !== "spending" || money);
  return can(asked) ? asked : PRIMARIES.find(can);
};

/** The spans a window of `window` minutes offers: the whole of it, and an hour or half hour inside it. */
export const spansFor = (window: number): Span[] => SPANS.filter((span) => span === "all" || (span === "first30" ? window > 30 : window > 60));

/** The ticks [from, to) a span covers, clipped to the `shared` ticks both arms reached from `at`. */
export function spanTicks(span: Span, at: number, shared: number, minutesPerTick: number): [number, number] {
  const end = at + shared, of = (minutes: number): number => Math.round(minutes / minutesPerTick);
  if (span === "first30") return [at, Math.min(end, at + of(30))];
  if (span === "first60") return [at, Math.min(end, at + of(60))];
  if (span === "last60") return [Math.max(at, end - of(60)), end];
  return [at, end];
}

export interface Outcome { a: number; b: number; from: number; to: number; unit: string }

/** The primary outcome in each arm over the span, or why it was not measured: spending without Banking, passers-by where
 *  an arm cannot say where the door stands over the whole span. */
export function primaryOutcome(trial: BranchTrial, primary: Primary, span: Span, at: number, place: string): Outcome | string {
  const c = trial.comparison, perTick = trial.readings.a[0]?.tickMinutes;
  if (perTick === undefined) return "no arm reached the first tick";
  const [from, to] = spanTicks(span, at, c.coverage.shared, perTick);
  const minute = (tick: number): number => c.a.fromMinute + (tick - at) * perTick;
  const fromMinute = minute(from), toMinute = minute(to);
  const result = (a: number, b: number, unit: string): Outcome => ({ a, b, from: fromMinute, to: toMinute, unit });
  if (primary === "entries") {
    const count = (series: number[]): number => (to > from ? (series[to - at - 1] ?? 0) - (from > at ? series[from - at - 1] ?? 0 : 0) : 0);
    return result(count(c.a.series), count(c.b.series), "entries");
  }
  if (primary === "visits") {
    // By tick, never by clock minute: a span across midnight runs from 23:59 to 00:03 and its clock starts again.
    const count = (arm: typeof c.a): number => arm.arrivals.filter((x) => x.tick >= from && x.tick < to).length;
    return result(count(c.a), count(c.b), "stops");
  }
  if (primary === "passers") {
    if (!trial.passing) return "this run kept no walking record";
    const a = passersBy(trial.passing.a, c.a.arrivals, from, to), b = passersBy(trial.passing.b, c.b.arrivals, from, to);
    if (!a.measured) return "in arm A " + a.reason;
    if (!b.measured) return "in arm B " + b.reason;
    return result(a.passers.length, b.passers.length, "passers-by");
  }
  const sales = trial.sales;
  if (!sales?.a.banking || !sales.b.banking) return "no money moves in this run";
  const sum = (arm: typeof sales.a): number => arm.payments.filter((p) => p.place === place && p.tick >= from && p.tick < to).reduce((total, p) => total + p.amount, 0);
  return result(sum(sales.a), sum(sales.b), "spent");
}
