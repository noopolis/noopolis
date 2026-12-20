// One run's measures as plain numbers, so a branched what-if can read each arm (a run of its own) side by side.
import { PlaceReadingStore, readout } from "./instrument-readings.ts";
import { scopeReadings, type Scope } from "./instrument-scopes.ts";
import { DEFAULT_OPTIONS, type HealthThreshold, type InstrumentOptions } from "./instrument-vitals.ts";

export interface RunMeasures {
  scope: string;
  /** The last tick the run read. Arms compared at the same tick are comparable. */
  tick: number;
  visits: number;
  queuePeak: number;
  /** Mood now and its 24 h average over person readings; null while no group of the smallest size was there. */
  mood: { now: number; day: number; samples: number; people: number } | null;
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
    scope: scope.value, tick: store.tick, visits: place?.visits ?? 0,
    queuePeak: readout(place, "queue")?.peak ?? 0,
    mood: mood && day ? { now: mood.value, day: day.value, samples: day.samples, people: who } : null,
    energy: energy ? { threshold: o.threshold, low: energy.value, of: energy.of, distinct: minute === undefined ? 0 : place?.window.distinctLow(o.threshold, minute).size ?? 0 } : null,
    cases: cases ? { level: o.level, transit: o.transit, count: cases.value } : null,
  };
}
