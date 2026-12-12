import { describe, expect, it } from "vitest";
import type { EventDraft } from "./console-event.ts";
import { NO_FILTER, rowTest } from "./event-filter.ts";
import { EventStore } from "./event-store.ts";

const draft = (tick: number, text: string, over: Partial<EventDraft> = {}): EventDraft => ({
  type: "action", kind: "verb", tick, text, ref: { source: "world", at: tick, run: "r", list: "world" }, ...over,
});

describe("EventStore", () => {
  it("keeps rows in tick order when a later batch reaches back", () => {
    const store = new EventStore(NO_FILTER);
    store.add([draft(1, "a"), draft(5, "b"), draft(9, "c")]);
    store.add([draft(6, "d"), draft(3, "e"), draft(9, "f")]);
    expect(store.rows.map((row) => row.text)).toEqual(["a", "e", "b", "d", "c", "f"]);
  });

  it("filters new rows as they land, the same as filtering everything again", () => {
    const filter = { ...NO_FILTER, agents: new Set(["ada"]) };
    const store = new EventStore(filter);
    const batches = [
      [draft(1, "a", { agent: "ada" }), draft(2, "b", { agent: "bo" })],
      [draft(4, "c", { agent: "ada" }), draft(1, "d", { agent: "ada" })],
      [draft(3, "e", { agent: "bo", others: ["ada"] }), draft(8, "f")],
    ];
    for (const batch of batches) store.add(batch);
    const incremental = store.rows.map((row) => row.text);
    store.filter(filter);
    expect(store.rows.map((row) => row.text)).toEqual(incremental);
    expect(incremental).toEqual(["a", "d", "e", "c"]);
    const test = rowTest(filter);
    expect(store.rows.every(test)).toBe(true);
  });

  it("lets the oldest tenth go past its bound", () => {
    const store = new EventStore(NO_FILTER, 100);
    store.add(Array.from({ length: 101 }, (_, i) => draft(i, "row " + i)));
    expect(store.size).toBe(91);
    expect(store.dropped).toBe(10);
    expect(store.rows[0]?.text).toBe("row 10");
    expect(store.lastTick).toBe(100);
  });

  it("finds a row by number and clears", () => {
    const store = new EventStore(NO_FILTER);
    store.add([draft(1, "a"), draft(2, "b")]);
    const second = store.rows[1];
    expect(second && store.bySeq(second.seq)?.text).toBe("b");
    const version = store.version;
    store.clear();
    expect(store.size).toBe(0);
    expect(store.version).toBeGreaterThan(version);
  });
});
