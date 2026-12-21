import { describe, expect, it } from "vitest";
import type { ScannedTick } from "../../../simulation/live/index.ts";
import type { TourCall } from "../../shared/index.ts";
import { EventFeed, recordsPage, tourRow, type FeedSources, type RecordsCursor, type RecordsPage } from "./event-feed.ts";
import { NO_FILTER } from "./event-filter.ts";
import { EventStore } from "./event-store.ts";
import { WallTicks } from "./ledger-events.ts";

const recorded = (tick: number, events: unknown[] = []): ScannedTick => ({ tick, simTime: tick * 60, localMinute: 480 + tick, events, messages: [], actResults: [] });

function sources(ticks: ScannedTick[], pages: (cursor: RecordsCursor) => RecordsPage | null, tour: TourCall[] = []): FeedSources {
  return {
    scan: async (after, max) => ticks.filter((t) => t.tick > after).slice(0, max),
    records: async (cursor) => pages(cursor),
    tour: (since) => ({ next: tour.length, calls: tour.slice(since).map((call, i) => ({ n: since + i, call })) }),
  };
}

const page = (run: string, cursor: RecordsCursor, world: Record<string, unknown>[], extra: Partial<RecordsPage> = {}): RecordsPage => ({
  run, cursor: { ...cursor, world: cursor.world + world.length }, world: world.map((entry, i) => ({ at: cursor.world + i, entry })), calls: [], memory: [], causal: [], more: false, ...extra,
});

describe("EventFeed", () => {
  it("reads each source from where it stopped and places world rows where their agent arrived", async () => {
    const store = new EventStore(NO_FILTER);
    const ticks = [recorded(1, [{ kind: "presence.arrived", actor: "ada", target: "cafe", payload: { tick: 1 } }]), recorded(2)];
    let world: Record<string, unknown>[] = [{ kind: "verb", tick: 2, time: "08:02", agent: "ada", verb: "wait", params: {}, result: "ok" }];
    const feed = new EventFeed(sources(ticks, (cursor) => page("run-1", cursor, world.slice(cursor.world))), store, (id) => id, new WallTicks());
    expect(await feed.poll()).toBe(false);
    expect(store.rows.map((row) => [row.type, row.tick, row.place])).toEqual([["arrival", 1, "cafe"], ["action", 2, "cafe"]]);
    world = [...world, { kind: "wake", tick: 3, time: "08:03", agent: "ada" }];
    await feed.poll();
    expect(store.size).toBe(5);
    expect(store.rows.map((row) => row.type)).toEqual(["arrival", "action", "mind"]);
  });

  it("starts the world record over for a new mind run and the whole console over for a new session", async () => {
    const store = new EventStore(NO_FILTER);
    let run = "run-1", world: Record<string, unknown>[] = [{ kind: "wake", tick: 1, agent: "ada" }, { kind: "wake", tick: 2, agent: "ada" }];
    const feed = new EventFeed(sources([recorded(5)], (cursor) => page(run, cursor, world.slice(cursor.world))), store, (id) => id, new WallTicks());
    await feed.poll();
    run = "run-2";
    world = [{ kind: "decided", tick: 3, agent: "ada", text: "rests" }];
    expect(await feed.poll()).toBe(true);
    await feed.poll();
    expect(store.rows.filter((row) => row.ref.source === "world").map((row) => row.kind)).toEqual(["wake", "wake", "decided"]);
    feed.saw(5);
    feed.saw(0);
    expect(store.size).toBe(0);
  });

  it("reads ledgers and storyteller calls, placing them by the wall clock", async () => {
    const store = new EventStore(NO_FILTER), clock = new WallTicks();
    clock.note(Date.parse("2026-12-11T10:00:00Z"), 7);
    const memory = [{ agent: "ada", event: { type: "memory.recalled", createdAt: "2026-12-11T10:00:01Z", content: { kind: "text", text: "tea" } } }];
    const call: TourCall = { at: "2026-12-11T10:00:02Z", purpose: "tour", source: "endpoint", provider: "ollama", model: "qwen", ms: 30, stop: "stop", system: "s", messages: [], reply: "Once upon a canal." };
    const feed = new EventFeed(sources([], (cursor) => page("r", cursor, [], { memory }), [call]), store, (id) => id, clock);
    await feed.poll();
    expect(store.rows.map((row) => [row.type, row.tick, row.ref.source])).toEqual([["recall", 7, "mneme"], ["model", 7, "tour"]]);
    expect(tourRow(0, { ...call, error: "boom" }, 1).text).toContain("error: boom");
    // A tour film's family message shows as one, with its tokens and time.
    const family: TourCall = { ...call, purpose: "family", source: "browser", provider: "webllm", model: "Qwen2.5-0.5B-Instruct-q4f16_1-MLC",
      ms: 412, reply: "On my way to school.", tokens: { input: 180, output: 9, total: 189 } };
    expect(tourRow(1, family, 2).text).toBe("Family message · webllm/Qwen2.5-0.5B-Instruct-q4f16_1-MLC · 189 tokens · 412 ms · On my way to school.");
  });

  it("reads the run's model calls from its observer record", async () => {
    const store = new EventStore(NO_FILTER);
    const call = { kind: "model", tick: 3, agent: "ada", purpose: "narrator", provider: "p", model: "m", ms: 9, asked: 2, reply: "Hi." };
    const feed = new EventFeed(sources([], (cursor) => page("r", cursor, [], cursor.calls ? {} : { calls: [{ at: 0, entry: call }], cursor: { ...cursor, calls: 1 } })), store, (id) => id, new WallTicks());
    await feed.poll();
    await feed.poll();
    expect(store.rows.map((row) => [row.type, row.ref])).toEqual([["model", { source: "world", at: 0, run: "r", list: "calls" }]]);
  });

  it("accepts only record pages", () => {
    expect(recordsPage(null)).toBeNull();
    expect(recordsPage({ cursor: {}, world: [], calls: [] })).not.toBeNull();
    expect(recordsPage({ world: "x" })).toBeNull();
  });
});
