import { describe, expect, it } from "vitest";
import { CAUSAL_VERSION, causalRow, contentText, memoryRow, memoryType, WallTicks, wallTicks } from "./ledger-events.ts";

const name = (id: string): string => (id === "ada" ? "Ada" : id);

describe("ledger events", () => {
  it("types memory reads apart from writes", () => {
    expect(memoryType("memory.recalled")).toBe("recall");
    expect(memoryType("memory.located")).toBe("recall");
    expect(memoryType("memory.registered")).toBe("memory");
    expect(memoryType("memory.forgotten")).toBe("memory");
  });

  it("reads every kind of memory content", () => {
    expect(contentText({ kind: "text", text: "likes tea" })).toBe("likes tea");
    expect(contentText({ kind: "claim", subject: "Bo", predicate: "owes", object: "5" })).toBe("Bo owes 5");
    expect(contentText({ kind: "relationship", from: "Ada", relation: "trusts", to: "Bo" })).toBe("Ada trusts Bo");
    expect(contentText(null)).toBe("");
  });

  it("places a Mneme ledger line at the tick seen when it was written", () => {
    const clock = new WallTicks();
    clock.note(Date.parse("2026-12-11T10:00:00Z"), 5);
    clock.note(Date.parse("2026-12-11T10:00:10Z"), 6);
    const row = memoryRow("ada", { type: "memory.registered", createdAt: "2026-12-11T10:00:05Z", scope: "current", sensitivity: "secret", content: { kind: "text", text: "the code is 4" } }, name, (iso) => clock.tickAt(iso));
    expect(row).toMatchObject({ type: "memory", kind: "memory.registered", tick: 5, agent: "ada", ref: { source: "mneme" } });
    expect(row.text).toBe("Ada remembers (secret) · current · the code is 4");
  });

  it("reads causal envelopes and skips other lines", () => {
    const envelope = { version: CAUSAL_VERSION, type: "turn.input.submitted", recorded_at: "2026-12-11T10:00:00Z", emitter: { system: "daimon", stream_id: "s", seq: 3 }, payload: { turn_id: "t-1" } };
    expect(causalRow("ada", envelope, name, () => 9)).toMatchObject({ type: "turn", kind: "turn.input.submitted", tick: 9, text: "Ada · turn.input.submitted · t-1 · daimon #3" });
    expect(causalRow("ada", { type: "x" }, name, () => 0)).toBeNull();
  });

  it("maps wall clock to ticks, starts over on a restart and stays bounded", () => {
    const clock = new WallTicks(10);
    for (let i = 0; i < 30; i++) clock.note(1000 + i * 100, i);
    expect(clock.tickAt(new Date(1000 + 29 * 100 + 50).toISOString())).toBe(29);
    expect(clock.tickAt("not a date")).toBe(29);
    clock.note(99_999, 0);
    expect(clock.tickAt(new Date(100_000).toISOString())).toBe(0);
    expect(wallTicks("p1")).toBe(wallTicks("p1"));
  });
});
