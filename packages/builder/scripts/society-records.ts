// What the events console reads of a society run, page by page from a cursor: the run's world record (world.jsonl),
// its model calls (the observer record's `model` entries, society-lines.ts), each agent's Mneme ledger
// (memory/events.jsonl) and each agent's causal ledger (Daimon's telemetry/causal.jsonl, noopolis.causal-event.v1).
// Nothing is copied into a log of its own: each page is read from those records, with long text cut short; `recordAt`
// hands back one entry whole.
import type { WorldEntry } from "./society-world.ts";

/** Where the console stands in each record: world entries and model calls read, and characters read of each ledger. */
export interface RecordsCursor { world: number; calls?: number; memory: Record<string, number>; causal: Record<string, number> }
export interface LedgerRow { agent: string; event: Record<string, unknown> }
export interface EntryRow { at: number; entry: Record<string, unknown> }
export interface RecordsPage { cursor: RecordsCursor; world: EntryRow[]; calls: EntryRow[]; memory: LedgerRow[]; causal: LedgerRow[]; more: boolean }

export interface RecordsSource {
  record: readonly WorldEntry[];
  /** The run's model calls, oldest first. */
  calls: readonly Readonly<Record<string, unknown>>[];
  agents: readonly string[];
  /** The text of an agent's ledger: its Mneme ledger, or its causal ledger. */
  ledger: (agent: string, name: "memory" | "causal") => Promise<string>;
}

/** Text in a page is cut to this many characters; the whole entry comes from `recordAt`. */
export const BRIEF = 240;
/** Entries of one list in one page. */
export const PAGE = 4000;
const LARGE = new Set(["system", "messages"]);

const cut = (value: unknown, depth = 0): unknown => {
  if (typeof value === "string") return value.length > BRIEF ? value.slice(0, BRIEF) + "…" : value;
  if (Array.isArray(value)) return depth > 2 ? value.length : value.slice(0, 12).map((item) => cut(item, depth + 1));
  if (value && typeof value === "object") return depth > 2 ? {} : Object.fromEntries(Object.entries(value).map(([key, item]) => [key, cut(item, depth + 1)]));
  return value;
};

/** A record entry with its long text cut short and a model call's prompt left out. */
export function briefEntry(entry: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(entry)) if (!(entry["kind"] === "model" && LARGE.has(key))) out[key] = cut(value);
  return out;
}

/** The complete JSON lines of `text` past `from`, and where the next read starts. A line still being written waits. */
export function newLines(text: string, from: number): { rows: Record<string, unknown>[]; next: number } {
  const start = from > text.length ? 0 : from, end = text.lastIndexOf("\n") + 1;
  if (end <= start) return { rows: [], next: start };
  const rows: Record<string, unknown>[] = [];
  for (const line of text.slice(start, end).split("\n")) {
    if (!line.trim()) continue;
    try {
      const row: unknown = JSON.parse(line);
      if (row && typeof row === "object" && !Array.isArray(row)) rows.push(row as Record<string, unknown>);
    } catch { /* a torn line is skipped, as a ledger reader does */ }
  }
  return { rows, next: end };
}

/** One page of every record from `cursor` on. */
const pageOf = (list: readonly Readonly<Record<string, unknown>>[], at: number): { rows: EntryRow[]; next: number } => {
  const from = Math.min(at, list.length), to = Math.min(list.length, from + PAGE);
  return { rows: list.slice(from, to).map((entry, index) => ({ at: from + index, entry: briefEntry(entry) })), next: to };
};

export async function readRecords(source: RecordsSource, cursor: RecordsCursor): Promise<RecordsPage> {
  const world = pageOf(source.record, cursor.world), calls = pageOf(source.calls, cursor.calls ?? 0);
  const next: RecordsCursor = { world: world.next, calls: calls.next, memory: { ...cursor.memory }, causal: { ...cursor.causal } };
  const memory: LedgerRow[] = [], causal: LedgerRow[] = [];
  for (const agent of source.agents) {
    for (const [name, rows] of [["memory", memory], ["causal", causal]] as const) {
      const read = newLines(await source.ledger(agent, name).catch(() => ""), cursor[name][agent] ?? 0);
      next[name][agent] = read.next;
      for (const event of read.rows) rows.push({ agent, event: briefEntry(event) });
    }
  }
  return { cursor: next, world: world.rows, calls: calls.rows, memory, causal, more: world.next < source.record.length || calls.next < source.calls.length };
}

/** One entry whole, by its place in its list. */
export const recordAt = <T>(list: readonly T[], at: number): T | null => list[at] ?? null;
