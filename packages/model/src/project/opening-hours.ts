// When a place lets visitors in. A place's visitor hours are those of what it offers besides work (eating at a
// bakery, care at a clinic); a place that offers only work keeps its working hours. A home has none: it is always
// open to its own people and no one visits it by the clock. Members and staff come and go outside these hours.
import type { PlaceAffordance } from "./place-kinds.ts";
import { isAffordanceOpen, resolvePlaceAffordances } from "./place-purposes.ts";
import type { Society } from "./schema.ts";

export type OpenWindow = readonly [number, number];

/** The windows a place's visitors may come in, from its affordances; empty means no hours to keep. */
export function visitorWindows(affordances: readonly PlaceAffordance[]): OpenWindow[] {
  if (affordances.some((affordance) => affordance.kind === "home")) return [];
  const offers = affordances.filter((affordance) => affordance.kind !== "work");
  const kept = offers.length ? offers : affordances;
  if (kept.some((affordance) => !affordance.hours)) return [];
  return kept.flatMap((affordance) => (affordance.hours ? [affordance.hours] : []));
}

/** Whether a place with these windows lets visitors in at `minute` of the day; no windows means always. */
export const openAt = (windows: readonly OpenWindow[], minute: number): boolean =>
  !windows.length || windows.some((hours) => isAffordanceOpen({ kind: "open", satisfies: [], hours }, ((minute % 1440) + 1440) % 1440));

/** Whether a place is open to visitors for the whole of a stay, from arriving to leaving. */
export const openThrough = (windows: readonly OpenWindow[], from: number, to: number): boolean => {
  for (let minute = from; minute < to; minute += 5) if (!openAt(windows, minute)) return false;
  return openAt(windows, to);
};

/** The next minute of the day a closed place opens, or undefined when it is open now or never opens. */
export function nextOpening(windows: readonly OpenWindow[], minute: number): number | undefined {
  if (openAt(windows, minute)) return undefined;
  for (let later = 5; later < 1440; later += 5) if (openAt(windows, minute + later)) return (minute + later) % 1440;
  return undefined;
}

/** A place's visitor windows in the design, by its id. */
export const placeWindows = (s: Society, placeId: string): OpenWindow[] => visitorWindows(resolvePlaceAffordances(s, placeId));
