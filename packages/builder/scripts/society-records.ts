// What the events console reads of a society run, page by page from a cursor: the run's world record (world.jsonl, with
// its `model` entries), each agent's Mneme ledger (memory/events.jsonl) and each agent's causal ledger (Daimon's
// telemetry/causal.jsonl, noopolis.causal-event.v1). Nothing is copied into a log of its own: each page is read from
// those records, with long text cut short; `recordAt` hands back one world entry whole.
import type { WorldEntry } from "./society-world.ts";

/** Where the console stands in each record: world entries read, and characters read of each agent's ledgers. */
export interface RecordsCursor { world: number; memory: Record<string, number>; causal: Record<string, number> }
export interface LedgerRow { agent: string; event: Record<string, unknown> }
export interface RecordsPage { cursor: RecordsCursor; world: { at: number; entry: Record<string, unknown> }[]; memory: LedgerRow[]; causal: LedgerRow[]; more: boolean }

export interface RecordsSource {
  record: readonly WorldEntry[];
  agents: readonly string[];
  /** The text of an agent's ledger: its Mneme ledger, or its causal ledger. */
  ledger: (agent: string, name: "memory" | "causal") => Promise<string>;
}

/** Text in a page is cut to this many characters; the whole entry comes from `recordAt`. */
export const BRIEF = 240;
/** World entries in one page. */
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
export async function readRecords(source: RecordsSource, cursor: RecordsCursor): Promise<RecordsPage> {
  const from = Math.min(cursor.world, source.record.length), to = Math.min(source.record.length, from + PAGE);
  const world = source.record.slice(from, to).map((entry, index) => ({ at: from + index, entry: briefEntry(entry) }));
  const next: RecordsCursor = { world: to, memory: { ...cursor.memory }, causal: { ...cursor.causal } };
  const memory: LedgerRow[] = [], causal: LedgerRow[] = [];
  for (const agent of source.agents) {
    for (const [name, rows] of [["memory", memory], ["causal", causal]] as const) {
      const read = newLines(await source.ledger(agent, name).catch(() => ""), cursor[name][agent] ?? 0);
      next[name][agent] = read.next;
      for (const event of read.rows) rows.push({ agent, event: briefEntry(event) });
    }
  }
  return { cursor: next, world, memory, causal, more: to < source.record.length };
}

/** One world entry whole, by its place in the record. */
export const recordAt = (record: readonly WorldEntry[], at: number): WorldEntry | null => record[at] ?? null;
