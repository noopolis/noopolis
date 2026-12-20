// Simulated daily self-reports. Nothing here is a real survey: once per resident per simulated day, from REPORT_HOUR on,
// the resident files one report whose stress is a fixed proxy of their own simulated state, so the same state always
// gives the same number:
//
//   stress (0 to 10) = 10 * (hunger + (100 - energy)) / 200, rounded to one decimal
//
// Hunger is the unmet need and 100 - energy the energy deficit, both 0 to 100 as the needs model writes them. Mood is
// left out on purpose: it is its own instrument, and a stress built from it would only repeat it. A resident whose vitals
// the frame does not carry files no report, and a report is never filled in with a zero. The board gives no report time,
// so the evening (20:00 local) is used.
import { MIN_GROUP, type ReadingVitals } from "./instrument-vitals.ts";

export const REPORT_HOUR = 20;
export const REPORT_MINUTE = REPORT_HOUR * 60;

export const STRESS_MODEL = "Simulated stress, 0 to 10, from hunger and the energy deficit";

/** The proxy above, or undefined when an input is missing or outside 0 to 100. */
export function stressProxy(v: Partial<ReadingVitals> | undefined): number | undefined {
  if (!v || typeof v.hunger !== "number" || typeof v.energy !== "number") return undefined;
  if (![v.hunger, v.energy].every((x) => Number.isFinite(x) && x >= 0 && x <= 100)) return undefined;
  return Math.round(((v.hunger + (100 - v.energy)) / 20) * 10) / 10;
}

/** One filed report, kept with the tick it was filed on so a replay can show only what the cursor has reached. */
export interface StressReport { tick: number; day: number; stress: number; id: string }
export type PlaceStress = StressReport[];

export interface ReportState {
  /** The local clock's offset from the run's tick count, set by the first frame: clock minute = tick * tickMinutes + offset. */
  offset: number | undefined;
  /** The day each resident last filed, so nobody files twice in a day. */
  filed: Map<string, number>;
}
export const newReportState = (): ReportState => ({ offset: undefined, filed: new Map() });

/** "07:05" or "07:05:30" as minutes of the day. */
export function clockMinutes(time: string): number | undefined {
  const m = /^(\d{1,2}):(\d{2})/.exec(time);
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? Number(m[1]) * 60 + Number(m[2]) : undefined;
}

export interface ReportAgent { id: string; place?: string }
export interface Filed { tick: number; day: number; place: string; stress: number; id: string; /** The day this resident filed before, so a repeated tick can take the report back. */ prev: number | undefined }

/**
 * The reports filed on this frame, by place. A day is counted from the clock the first frame set, so a jump ahead lands
 * on the right day and a frame at or after the report hour files for anyone who has not yet filed that day.
 */
export function foldReports(agents: readonly ReportAgent[], vitals: Readonly<Record<string, ReadingVitals>> | undefined, state: ReportState, tick: number, tickMinutes: number | undefined, time: string): Filed[] {
  const tod = clockMinutes(time);
  if (!vitals || !tickMinutes || tod === undefined) return [];
  state.offset ??= tod - tick * tickMinutes;
  const abs = tick * tickMinutes + state.offset;
  const day = Math.floor((abs + 1e-6) / 1440);
  if (tod < REPORT_MINUTE) return [];
  const out: Filed[] = [];
  for (const a of agents) {
    const stress = stressProxy(vitals[a.id]);
    if (stress === undefined || !a.place || state.filed.get(a.id) === day) continue;
    out.push({ tick, day, place: a.place, stress, id: a.id, prev: state.filed.get(a.id) });
    state.filed.set(a.id, day);
  }
  return out;
}

export interface StressReadout { day: number; value: number; reports: number }
/** The newest day with reports at this place up to `asOf` (a replay cursor): its average once at least MIN_GROUP residents filed, else hidden for privacy. */
export function stressOf(stress: PlaceStress | undefined, asOf = Infinity): { read: StressReadout | null; hidden: boolean } {
  const seen = (stress ?? []).filter((r) => r.tick <= asOf);
  if (seen.length === 0) return { read: null, hidden: false };
  const day = Math.max(...seen.map((r) => r.day));
  const today = seen.filter((r) => r.day === day);
  const n = new Set(today.map((r) => r.id)).size;
  return n >= MIN_GROUP ? { read: { day, value: today.reduce((s, r) => s + r.stress, 0) / today.length, reports: today.length }, hidden: false } : { read: null, hidden: true };
}

/** What a run keeps so a reopened page still has the reports filed before it: the clock offset, who filed on which day, every report. */
export interface SavedReports { offset: number; lastTick: number; filed: [string, number][]; reports: (StressReport & { place: string })[] }
