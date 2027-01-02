import type { Left } from "./society-world-types.ts";

/** Everything that lies loose at a place as the page shows it, sent whole each time something there changes. */
export interface ThingsSignal { kind: "things"; place: string; things: { item: string; spot?: string }[] }

// The stock at the opening and a morning that is carried over set every place, the other changes one.
const OPENING: ReadonlySet<string> = new Set(["portable-stock", "personal-morning"]), CHANGES: ReadonlySet<string> = new Set(["leave-item", "take", "ready"]);

export function thingSignals(kind: string, { place, from }: Record<string, unknown>, left: () => readonly Left[]): ThingsSignal[] {
  const opening = OPENING.has(kind);
  // What somebody takes from a hand never lay anywhere.
  if (!opening && (!CHANGES.has(kind) || typeof place !== "string" || from !== undefined)) return [];
  // Counted piles are the goods of a shop or a workshop, which its shelves already show.
  const loose = left().filter((entry) => !entry.pile), places = opening ? [...new Set(loose.map((entry) => entry.place))] : [String(place)];
  return places.map((id) => ({ kind: "things", place: id, things: loose.filter((entry) => entry.place === id).map(({ item, spot }) => ({ item: item.label, ...(spot && { spot }) })) }));
}
