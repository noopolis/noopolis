// Reads the session's records into the console's store, from where it last stopped: the Simfile recording tick by tick,
// the mind run's world record and each LLM body's Mneme and causal ledgers page by page, and the tour storyteller's
// calls. One poll reads a bounded amount, so a long run catches up over a few polls instead of one long task.
import type { ScannedTick } from "../../../simulation/live/index.ts";
import type { TourCall } from "../../shared/index.ts";
import type { EventDraft, Namer } from "./console-event.ts";
import type { EventStore } from "./event-store.ts";
import { causalRow, memoryRow, type WallTicks } from "./ledger-events.ts";
import { simfileRows } from "./simfile-events.ts";
import { worldRow } from "./world-events.ts";

export interface RecordsCursor { world: number; calls: number; memory: Record<string, number>; causal: Record<string, number> }
export interface RecordsPage {
  run: string;
  cursor: RecordsCursor;
  world: { at: number; entry: Record<string, unknown> }[];
  calls: { at: number; entry: Record<string, unknown> }[];
  memory: { agent: string; event: Record<string, unknown> }[];
  causal: { agent: string; event: Record<string, unknown> }[];
  more: boolean;
}

export interface FeedSources {
  /** Recorded ticks after `tick`, at most `max`. */
  scan(tick: number, max: number): Promise<ScannedTick[]>;
  /** The mind run's records from `cursor`, or null when no mind runs. */
  records(cursor: RecordsCursor): Promise<RecordsPage | null>;
  /** The storyteller's calls numbered `since` on. */
  tour(since: number): { next: number; calls: { n: number; call: TourCall }[] };
}

/** Ticks read from the recording in one poll, at most. */
export const TICKS_PER_POLL = 200;

const isPage = (value: unknown): value is RecordsPage =>
  !!value && typeof value === "object" && "cursor" in value && "world" in value && Array.isArray((value as { world: unknown }).world)
  && "calls" in value && Array.isArray((value as { calls: unknown }).calls);

export const recordsPage = (value: unknown): RecordsPage | null => (isPage(value) ? value : null);

export class EventFeed {
  private tick = -1;
  private cursor: RecordsCursor = { world: 0, calls: 0, memory: {}, causal: {} };
  private run = "";
  private tourNext = 0;
  private readonly where = new Map<string, string>();
  private readonly clock: WallTicks;
  private readonly sources: FeedSources;
  private readonly store: EventStore;
  private readonly name: Namer;

  constructor(sources: FeedSources, store: EventStore, name: Namer, clock: WallTicks) {
    this.clock = clock;
    this.sources = sources;
    this.store = store;
    this.name = name;
  }

  /** The last tick of the session recording read so far, -1 before the first. */
  get read(): number { return this.tick; }

  /** The live tick now: a tick behind what was read means the session started again, so the console does too. */
  saw(tick: number, ms = Date.now()): void {
    if (tick < this.tick) this.restart();
    this.clock.note(ms, tick);
  }

  restart(): void {
    this.tick = -1;
    this.where.clear();
    this.store.clear();
    this.cursor = { world: 0, calls: 0, memory: {}, causal: {} };
    this.tourNext = 0;
  }

  /** Where an agent was last seen arriving, for rows of the world record that name no place. */
  private placeOf = (agent: string): string | undefined => this.where.get(agent);

  private track(rows: readonly EventDraft[]): void {
    for (const row of rows) {
      if (!row.agent) continue;
      if (row.type === "arrival" && row.place) this.where.set(row.agent, row.place);
      else if (row.type === "departure") this.where.delete(row.agent);
    }
  }

  /** Reads what is new; true when a source has more waiting. */
  async poll(): Promise<boolean> {
    const rows: EventDraft[] = [];
    const ticks = await this.sources.scan(this.tick, TICKS_PER_POLL);
    for (const recorded of ticks) {
      const tickRows = simfileRows(recorded, this.name);
      this.track(tickRows);
      rows.push(...tickRows);
      this.tick = Math.max(this.tick, recorded.tick);
    }
    let more = ticks.length >= TICKS_PER_POLL;
    const page = await this.sources.records(this.cursor).catch(() => null);
    if (page) {
      if (page.run !== this.run) {
        // A new mind run writes a new world record: the old one's rows stay, read from the start of the new one.
        this.run = page.run;
        if (this.cursor.world > 0 || this.cursor.calls > 0) { this.cursor = { world: 0, calls: 0, memory: {}, causal: {} }; return true; }
      }
      this.cursor = page.cursor;
      const tickAt = (iso: string): number => this.clock.tickAt(iso);
      for (const { at, entry } of page.world) {
        const row = worldRow(entry, at, this.name, this.placeOf, page.run);
        if (row.type === "arrival" && row.agent && row.place) this.where.set(row.agent, row.place);
        rows.push(row);
      }
      for (const { at, entry } of page.calls) rows.push(worldRow(entry, at, this.name, this.placeOf, page.run, "calls"));
      for (const { agent, event } of page.memory) rows.push(memoryRow(agent, event, this.name, tickAt));
      for (const { agent, event } of page.causal) { const row = causalRow(agent, event, this.name, tickAt); if (row) rows.push(row); }
      more ||= page.more;
    }
    const tour = this.sources.tour(this.tourNext);
    this.tourNext = tour.next;
    for (const { n, call } of tour.calls) rows.push(tourRow(n, call, this.clock.tickAt(call.at)));
    this.store.add(rows);
    return more;
  }
}

/** A row for one tour model call: the storyteller's or a family message's. */
export function tourRow(n: number, call: TourCall, tick: number): EventDraft {
  const tokens = call.tokens ? call.tokens.total.toLocaleString("en") + " tokens" : "tokens not reported";
  const outcome = call.error ? "error: " + call.error : call.reply;
  return { type: "model", kind: "model", tick, text: ((call.purpose === "family" ? "Family message" : "Tour storyteller") + " · " + call.provider + "/" + call.model + " · " + tokens + " · " + call.ms + " ms · " + outcome).slice(0, 200),
    ref: { source: "tour", at: n } };
}
