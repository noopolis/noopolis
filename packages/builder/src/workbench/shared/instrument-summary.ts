// One run's measures as plain numbers, so a branched what-if can read each arm (a run of its own) side by side.
import { PlaceReadingStore, readout } from "./instrument-readings.ts";
import { stressOf } from "./instrument-reports.ts";
import { scopeReadings, type Scope } from "./instrument-scopes.ts";
import { DEFAULT_OPTIONS, type HealthThreshold, type InstrumentOptions } from "./instrument-vitals.ts";

export interface RunMeasures {
  scope: string;
  /** The last tick the run read. Arms compared at the same tick are comparable. */
  tick: number;
  /** The first tick it read and how many ticks it read from there: the observation its figures rest on. */
  first: number;
  frames: number;
  /** Exactly which ticks it read, as runs of consecutive ticks: two arms are compared only when these are equal. */
  observed: readonly (readonly [number, number])[];
  visits: number;
  queuePeak: number;
  /** Mood now and its 24 h average over person readings; null while no group of the smallest size was there. */
  mood: { now: number; day: number; samples: number; people: number } | null;
  /** The newest day of simulated stress reports (instrument-reports.ts), null while fewer than the smallest group filed. */
  stress: { day: number; value: number; reports: number } | null;
  /** New simulated cases since counting began (instrument-cases.ts), null before any frame with vitals. */
  cases: { level: 1 | 2; transit: boolean; count: number } | null;
  /** People at or below the threshold now, of those there, and each such person once since counting began. */
  energy: { threshold: HealthThreshold; low: number; of: number; distinct: number } | null;
}

export function summarizeRun(store: PlaceReadingStore, scope: Scope, o: InstrumentOptions = DEFAULT_OPTIONS): RunMeasures {
  const place = scopeReadings(store, scope);
  const mood = readout(place, "mood", store.tick);
  const minute = store.minute;
  const day = minute === undefined ? null : place?.window.stats(minute) ?? null;
  const who = minute === undefined ? 0 : place?.window.distinct(minute).size ?? 0;
  const energy = readout(place, "energy", store.tick, o);
  const cases = readout(place, "symptoms", undefined, o);
  return {
    scope: scope.value, tick: store.tick, first: store.firstTick, frames: store.frames, observed: store.observed, visits: place?.visits ?? 0,
    queuePeak: readout(place, "queue")?.peak ?? 0,
    mood: mood && day ? { now: mood.value, day: day.value, samples: day.samples, people: who } : null,
    energy: energy ? { threshold: o.threshold, low: energy.value, of: energy.of, distinct: minute === undefined ? 0 : place?.window.distinctLow(o.threshold, minute).size ?? 0 } : null,
    stress: stressOf(place?.stress).read,
    cases: cases ? { level: o.level, transit: o.transit, count: cases.value } : null,
  };
}

/** One arm of a branched run: its own store when it has one, else why there is nothing to read. */
export interface ArmInput { id: string; store: PlaceReadingStore | undefined }
export type ArmMeasures = { id: string; coverage: "none"; reason: string } | { id: string; coverage: "partial" | "full"; missing: string[]; measures: RunMeasures };

/**
 * Each arm's measures from the readings it actually produced. An arm with no frames is flagged, never read as zero; a
 * measure an arm lacks (no group of two, no vitals) is named in `missing` so two arms are never compared on a gap.
 */
export function summarizeArms(arms: readonly ArmInput[], scope: Scope, o: InstrumentOptions = DEFAULT_OPTIONS): ArmMeasures[] {
  return arms.map(({ id, store }): ArmMeasures => {
    if (!store || store.tick < 0) return { id, coverage: "none", reason: store ? "no frame read" : "no readings for this arm" };
    const measures = summarizeRun(store, scope, o);
    const missing = (["mood", "energy", "cases", "stress"] as const).filter((k) => measures[k] === null);
    return { id, coverage: missing.length ? "partial" : "full", missing, measures };
  });
}

/**
 * True when at least two arms read something and they observed the same thing: the same first tick, the same last tick and
 * the same number of ticks read between them (a run with gaps or a later start has fewer samples behind its figures). One
 * arm alone, or none, has nothing to be matched with.
 */
const same = (a: readonly (readonly [number, number])[], b: readonly (readonly [number, number])[]): boolean => a.length === b.length && a.every((r, i) => r[0] === b[i]![0] && r[1] === b[i]![1]);

export function armsMatched(arms: readonly ArmMeasures[]): boolean {
  const read = arms.flatMap((a) => (a.coverage === "none" ? [] : [a.measures]));
  if (read.length < 2) return false;
  const [head, ...rest] = read;
  return rest.every((m) => m.first === head!.first && m.tick === head!.tick && m.frames === head!.frames && same(m.observed, head!.observed));
}
