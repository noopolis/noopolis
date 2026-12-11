// The console's filters: event types (several), agents (several), one place, a tick range and free text. They
// combine: a row shows when it passes every one that is set.
import { DEFAULT_TYPES, type ConsoleEvent, type EventType } from "./console-event.ts";

export interface EventFilter {
  types: ReadonlySet<EventType>;
  /** Rows by or involving any of these agents; empty for everyone. */
  agents: ReadonlySet<string>;
  /** Rows at this place; empty for everywhere. */
  place: string;
  /** Inclusive tick range; either end may be open. */
  from?: number | undefined;
  to?: number | undefined;
  /** Words every shown row's line or kind contains, in any case. */
  text: string;
}

export const NO_FILTER: EventFilter = { types: DEFAULT_TYPES, agents: new Set(), place: "", text: "" };

/** The words of a search, lower case; a row must contain all of them. */
export const searchWords = (text: string): string[] => text.toLowerCase().split(/\s+/).filter(Boolean);

/** A test for one row, built once per filter so the words are split once. */
export function rowTest(filter: EventFilter): (row: ConsoleEvent) => boolean {
  const words = searchWords(filter.text), { types, agents, place, from, to } = filter;
  return (row) => {
    if (!types.has(row.type)) return false;
    if (from !== undefined && row.tick < from) return false;
    if (to !== undefined && row.tick > to) return false;
    if (place && row.place !== place) return false;
    if (agents.size && !(row.agent !== undefined && agents.has(row.agent)) && !row.others?.some((id) => agents.has(id))) return false;
    if (words.length) {
      const hay = (row.text + " " + row.kind).toLowerCase();
      for (const word of words) if (!hay.includes(word)) return false;
    }
    return true;
  };
}

/** Whether any filter narrows the list beyond the default types. */
export function isFiltered(filter: EventFilter): boolean {
  return filter.agents.size > 0 || !!filter.place || filter.from !== undefined || filter.to !== undefined || !!filter.text.trim()
    || filter.types.size !== DEFAULT_TYPES.size || [...DEFAULT_TYPES].some((type) => !filter.types.has(type));
}

/** The filter with one value toggled in a set field. */
export function toggled<T>(set: ReadonlySet<T>, value: T): Set<T> {
  const next = new Set(set);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next;
}

/** A tick range typed by the owner: "120", "120-300", "-300" or "120-"; ticks count from 1 as the clock shows them. */
export function parseTickRange(text: string): { from?: number; to?: number } | null {
  const trimmed = text.replace(/\s+/g, "");
  if (!trimmed) return {};
  const match = /^(\d*)(?:(-)(\d*))?$/.exec(trimmed);
  if (!match) return null;
  const [, a, dash, b] = match;
  const from = a ? Number(a) - 1 : undefined, to = dash ? (b ? Number(b) - 1 : undefined) : from;
  if (from !== undefined && to !== undefined && to < from) return null;
  return { ...(from !== undefined && { from }), ...(to !== undefined && { to }) };
}
