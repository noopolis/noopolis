// One row of the events console: what happened, when, who and where, and which record it was read from. Rows stay
// small (ids, a one-line summary, a pointer back to the record); the detail pane reads the record again for the rest.

/** What kind of thing happened; the console's type filter picks among these. */
export type EventType =
  | "tick" | "arrival" | "departure" | "transit" | "rule" | "act" | "refused" | "road" | "sim"
  | "action" | "world" | "purchase" | "wage" | "message" | "mind"
  | "memory" | "recall" | "model" | "turn";

export interface EventTypeInfo { id: EventType; label: string; group: string }

/** Every type, in the order the filter lists them, with the group it belongs to. */
export const EVENT_TYPES: readonly EventTypeInfo[] = [
  { id: "tick", label: "Ticks", group: "World" },
  { id: "arrival", label: "Arrivals", group: "World" },
  { id: "departure", label: "Departures", group: "World" },
  { id: "transit", label: "Transit", group: "World" },
  { id: "rule", label: "Rule firings", group: "World" },
  { id: "act", label: "Acts", group: "World" },
  { id: "refused", label: "Refused acts", group: "World" },
  { id: "road", label: "Roads", group: "World" },
  { id: "sim", label: "Other world events", group: "World" },
  { id: "action", label: "Agent actions", group: "Agents" },
  { id: "world", label: "World changes", group: "Agents" },
  { id: "purchase", label: "Purchases", group: "Agents" },
  { id: "wage", label: "Wages", group: "Agents" },
  { id: "message", label: "Messages", group: "Agents" },
  { id: "mind", label: "Wakes and decisions", group: "Minds" },
  { id: "memory", label: "Memory writes", group: "Minds" },
  { id: "recall", label: "Memory recalls", group: "Minds" },
  { id: "model", label: "Model calls", group: "Minds" },
  { id: "turn", label: "Turns (causal ledger)", group: "Minds" },
];

/** The types shown until the owner picks: everything but the per-tick rows. */
export const DEFAULT_TYPES: ReadonlySet<EventType> = new Set(EVENT_TYPES.map((type) => type.id).filter((id) => id !== "tick"));

/** Which record a row was read from. */
export type EventSource = "simfile" | "world" | "mneme" | "causal" | "tour";

export const SOURCE_LABELS: Readonly<Record<EventSource, string>> = {
  simfile: "Simfile run record",
  world: "Mind run record",
  mneme: "Mneme ledger",
  causal: "Causal ledger",
  tour: "Tour storyteller",
};

/** Where the detail pane finds the full record of a row. */
export type EventRef =
  | { source: "simfile"; tick: number; list: "events" | "messages" | "actResults" | "tick"; index: number }
  | { source: "world"; at: number; run: string; list: "world" | "calls" }
  | { source: "mneme" | "causal"; raw: Readonly<Record<string, unknown>> }
  | { source: "tour"; at: number };

/** A row before the store numbers it. */
export interface EventDraft {
  type: EventType;
  /** The record's own kind: presence.arrived, verb, memory.registered, model... */
  kind: string;
  tick: number;
  time?: string | undefined;
  /** Who did it, by id. */
  agent?: string | undefined;
  /** Anyone else it involved, by id. */
  others?: readonly string[] | undefined;
  /** Where it happened, by id. */
  place?: string | undefined;
  location?: [number, number] | undefined;
  /** One line, names already resolved. */
  text: string;
  ref: EventRef;
}

export interface ConsoleEvent extends EventDraft {
  /** The row's place in arrival order; unique while the console is open. */
  seq: number;
}

/** Turns an id into its name: a person, a place, a road. */
export type Namer = (id: string) => string;

export const plainNames: Namer = (id) => id;

/** A string field of a loosely typed record, or "" when it has none. */
export const field = (record: Readonly<Record<string, unknown>>, key: string): string => {
  const value = record[key];
  return typeof value === "string" ? value : typeof value === "number" || typeof value === "boolean" ? String(value) : "";
};

/** One line, never longer than the list shows. */
export const oneLine = (text: string, max = 200): string => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? flat.slice(0, max - 1) + "…" : flat;
};
