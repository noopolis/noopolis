// One run's measures as plain numbers, so a branched what-if can read each arm (a run of its own) side by side.
import { PlaceReadingStore, readout, windowAverage } from "./instrument-readings.ts";
import { scopeReadings, type Scope } from "./instrument-scopes.ts";
import type { HealthThreshold } from "./instrument-vitals.ts";

export interface RunMeasures {
  scope: string;
  /** The last tick the run read. Arms compared at the same tick are comparable. */
  tick: number;
  visits: number;
  queuePeak: number;
  /** Mood now and its 24 h average over person readings; null while no group of the smallest size was there. */
  mood: { now: number; day: number; samples: number; people: number } | null;
  /** People at or below the threshold now, of those there, and each such person once since counting began. */
  health: { threshold: HealthThreshold; low: number; of: number; distinct: number } | null;
}

export function summarizeRun(store: PlaceReadingStore, scope: Scope, threshold: HealthThreshold = 44): RunMeasures {
  const place = scopeReadings(store, scope);
  const mood = readout(place, "mood", store.tick);
  const day = windowAverage(place?.mood ?? [], store.tickMinutes);
  const health = readout(place, "health", store.tick, threshold);
  return {
    scope: scope.value, tick: store.tick, visits: place?.visits ?? 0,
    queuePeak: readout(place, "queue")?.peak ?? 0,
    mood: mood && day ? { now: mood.value, day: day.value, samples: day.samples, people: mood.people } : null,
    health: health ? { threshold, low: health.value, of: health.of, distinct: health.people } : null,
  };
}
