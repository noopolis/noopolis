// The console's rows, in tick order, within a bounded count: past it the oldest tenth goes. The rows a filter shows
// are kept beside them and grow with each batch, so a long run never refilters the whole list for new rows.
import type { ConsoleEvent, EventDraft } from "./console-event.ts";
import { rowTest, type EventFilter } from "./event-filter.ts";

/** Rows kept at most: a few hundred bytes each. */
export const ROWS_KEPT = 60_000;

/** The first index in `rows` (ordered by tick) whose tick is above `tick`. */
function after(rows: readonly ConsoleEvent[], tick: number): number {
  let low = 0, high = rows.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if ((rows[mid]?.tick ?? 0) <= tick) low = mid + 1;
    else high = mid;
  }
  return low;
}

export class EventStore {
  private all: ConsoleEvent[] = [];
  private shown: ConsoleEvent[] = [];
  private test: (row: ConsoleEvent) => boolean;
  private next = 0;
  private droppedCount = 0;
  private readonly kept: number;
  /** Bumped by every change, so a view knows to draw again. */
  version = 0;

  constructor(filter: EventFilter, kept = ROWS_KEPT) {
    this.test = rowTest(filter);
    this.kept = kept;
  }

  /** Adds a batch; rows of earlier ticks than the last kept slot in where their tick puts them. */
  add(drafts: readonly EventDraft[]): void {
    if (!drafts.length) return;
    const batch = drafts.map((draft) => ({ ...draft, seq: this.next++ })).sort((a, b) => a.tick - b.tick || a.seq - b.seq);
    const low = batch[0]?.tick ?? 0, cut = after(this.all, low);
    const tail = this.all.splice(cut);
    this.shown.length = after(this.shown, low);
    let i = 0, j = 0;
    while (i < tail.length || j < batch.length) {
      const a = tail[i], b = batch[j];
      const row = a && (!b || a.tick < b.tick || (a.tick === b.tick && a.seq < b.seq)) ? (i++, a) : (j++, b);
      if (!row) break;
      this.all.push(row);
      if (this.test(row)) this.shown.push(row);
    }
    if (this.all.length > this.kept) this.drop(Math.ceil(this.kept / 10));
    this.version++;
  }

  private drop(count: number): void {
    const gone = new Set(this.all.splice(0, count).map((row) => row.seq));
    let first = 0;
    while (first < this.shown.length && gone.has(this.shown[first]?.seq ?? -1)) first++;
    this.shown.splice(0, first);
    this.droppedCount += count;
  }

  /** Shows only the rows `filter` passes. */
  filter(filter: EventFilter): void {
    this.test = rowTest(filter);
    this.shown = this.all.filter(this.test);
    this.version++;
  }

  clear(): void {
    this.all = [];
    this.shown = [];
    this.droppedCount = 0;
    this.version++;
  }

  /** The rows the filter shows, oldest first. */
  get rows(): readonly ConsoleEvent[] { return this.shown; }
  /** Every row kept. */
  get size(): number { return this.all.length; }
  /** Rows let go to stay within the bound. */
  get dropped(): number { return this.droppedCount; }
  /** The last tick of any row. */
  get lastTick(): number { return this.all.at(-1)?.tick ?? -1; }
  /** A kept row by its number. */
  bySeq(seq: number): ConsoleEvent | undefined { return this.all.find((row) => row.seq === seq); }
}
