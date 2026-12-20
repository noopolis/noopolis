// What the live frames say about how people are doing, folded per place for the Measure instruments (mood and health):
// the average and the count below a threshold of the people standing there. Only totals leave this file: no person's own
// numbers are kept, and a place with fewer than MIN_GROUP people reads nothing.

/** The part of a person's vitals an instrument reads (0 to 100). */
export interface ReadingVitals { mood: number; energy: number; hunger: number }

/** An average over fewer people than this would show one person's own numbers, so it is not read. */
export const MIN_GROUP = 2;
/** Energy at or below these counts as worn down, the bands the app's own sentiment rules use for tired. */
export const HEALTH_THRESHOLDS = [30, 44, 60] as const;
export type HealthThreshold = (typeof HEALTH_THRESHOLDS)[number];

export interface PlaceVitals { people: number; mood: number; energy: number; ids: string[]; low: Record<HealthThreshold, string[]> }

/** One frame's per-place vitals of the people who stand in a place. */
export function foldVitals(agents: readonly { id: string; place?: string }[], vitals: Readonly<Record<string, ReadingVitals>> | undefined): Map<string, PlaceVitals> {
  const byPlace = new Map<string, PlaceVitals>();
  for (const agent of agents) {
    const own = vitals?.[agent.id];
    if (!own || !agent.place) continue;
    const at = byPlace.get(agent.place) ?? { people: 0, mood: 0, energy: 0, ids: [], low: { 30: [], 44: [], 60: [] } };
    at.people += 1;
    at.ids.push(agent.id);
    at.mood += own.mood;
    at.energy += own.energy;
    for (const t of HEALTH_THRESHOLDS) if (own.energy <= t) at.low[t].push(agent.id);
    byPlace.set(agent.place, at);
  }
  return byPlace;
}

/**
 * Simulated symptoms: fictional states read from a person's vitals with the bands the app's own sentiment rules use for
 * tired, hungry and sad. They are not a disease and are never described as one.
 */
export const SYMPTOMS = [
  { id: "tired", label: "Tired", has: (v: ReadingVitals): boolean => v.energy <= 44 },
  { id: "hungry", label: "Hungry", has: (v: ReadingVitals): boolean => v.hunger >= 66 },
  { id: "low-mood", label: "Low mood", has: (v: ReadingVitals): boolean => v.mood <= 56 },
] as const;
export const symptomCount = (v: ReadingVitals): number => SYMPTOMS.filter((s) => s.has(v)).length;
export type CaseLevel = 1 | 2;
export const CASE_LEVELS: readonly CaseLevel[] = [1, 2];

/** What an instrument's settings choose beyond its place and sampling: the energy threshold and the case counter's two choices. */
export interface InstrumentOptions { threshold: HealthThreshold; level: CaseLevel; transit: boolean }
export const DEFAULT_OPTIONS: InstrumentOptions = { threshold: 44, level: 1, transit: false };
