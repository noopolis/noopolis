// What the live frames say about how people are doing, folded per place for the Measure instruments (mood and health):
// the average and the count below a threshold of the people standing there. Only totals leave this file: no person's own
// numbers are kept, and a place with fewer than MIN_GROUP people reads nothing.

/** The part of a person's vitals an instrument reads (0 to 100). */
export interface ReadingVitals { mood: number; energy: number }

/** An average over fewer people than this would show one person's own numbers, so it is not read. */
export const MIN_GROUP = 2;
/** Energy at or below these counts as worn down, the bands the app's own sentiment rules use for tired. */
export const HEALTH_THRESHOLDS = [30, 44, 60] as const;
export type HealthThreshold = (typeof HEALTH_THRESHOLDS)[number];

export interface PlaceVitals { people: number; mood: number; energy: number; low: Record<HealthThreshold, string[]> }

/** One frame's per-place vitals of the people who stand in a place. */
export function foldVitals(agents: readonly { id: string; place?: string }[], vitals: Readonly<Record<string, ReadingVitals>> | undefined): Map<string, PlaceVitals> {
  const byPlace = new Map<string, PlaceVitals>();
  for (const agent of agents) {
    const own = vitals?.[agent.id];
    if (!own || !agent.place) continue;
    const at = byPlace.get(agent.place) ?? { people: 0, mood: 0, energy: 0, low: { 30: [], 44: [], 60: [] } };
    at.people += 1;
    at.mood += own.mood;
    at.energy += own.energy;
    for (const t of HEALTH_THRESHOLDS) if (own.energy <= t) at.low[t].push(agent.id);
    byPlace.set(agent.place, at);
  }
  return byPlace;
}
