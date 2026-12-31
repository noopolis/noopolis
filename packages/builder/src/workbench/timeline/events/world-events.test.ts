import { describe, expect, it } from "vitest";
import { modelPurpose, worldRow, worldType } from "./world-events.ts";

const names = new Map([["ada", "Ada"], ["bo", "Bo"], ["cafe", "Cafe"]]);
const name = (id: string): string => names.get(id) ?? id;
const entry = (kind: string, fields: Record<string, unknown> = {}) => ({ minute: 480, time: "08:00", tick: 12, kind, agent: "ada", ...fields });

describe("world record events", () => {
  it("separates offering an item and taking it", () => {
    expect(worldRow(entry("hand", { to: "bo", item: "tea" }), 0, name).text).toBe("Ada offers tea to Bo");
    expect(worldRow(entry("take", { agent: "bo", from: "ada", item: "tea" }), 1, name).text).toBe("Bo takes tea from Ada");
  });

  it("types each kind the world record holds", () => {
    expect(worldType(entry("verb"))).toBe("action");
    expect(worldType(entry("model"))).toBe("model");
    expect(worldType(entry("wake"))).toBe("mind");
    expect(worldType(entry("say"))).toBe("message");
    expect(worldType(entry("served"))).toBe("purchase");
    expect(worldType(entry("bank", { action: "wage" }))).toBe("wage");
    expect(worldType(entry("bank", { action: "pay" }))).toBe("purchase");
    expect(worldType(entry("unpaid"))).toBe("wage");
    expect(worldType(entry("used", { gives: "coffee" }))).toBe("purchase");
    expect(worldType(entry("used"))).toBe("world");
    expect(worldType(entry("board"))).toBe("transit");
    expect(worldType(entry("leave", { stop: "Dam" }))).toBe("transit");
    expect(worldType(entry("arrive"))).toBe("arrival");
    expect(worldType(entry("dress"))).toBe("world");
  });

  it("reads a world verb with its parameters, place and the record it came from", () => {
    const row = worldRow(entry("verb", { verb: "say", params: { text: "hello" }, result: "You say hello." }), 7, name, () => "cafe", "run-1");
    expect(row).toMatchObject({ type: "action", kind: "verb", tick: 12, time: "08:00", agent: "ada", place: "cafe", ref: { source: "world", at: 7, run: "run-1", list: "world" } });
    expect(row.text).toBe("Ada say text=hello → You say hello.");
  });

  it("names the others a purchase or a message involves", () => {
    expect(worldRow(entry("bank", { agent: "till-cafe", action: "wage", sum: 60, party: "bo", place: "cafe" }), 0, name)).toMatchObject({ type: "wage", others: ["bo"], place: "cafe" });
    expect(worldRow(entry("phone", { to: "bo", text: "hi" }), 0, name).text).toBe("Ada messages Bo: hi");
  });

  it("summarises a model call: what for, provider, tokens, latency and ticks", () => {
    const call = entry("model", { purpose: "council", part: "Shadow", provider: "ollama", model: "qwen3", tokens: { input: 90, output: 10, total: 100 }, ms: 812, asked: 10, reply: "Push harder." });
    const row = worldRow(call, 3, name);
    expect(row.type).toBe("model");
    expect(row.text).toBe("Inner part Shadow · Ada · ollama/qwen3 · 100 tokens · 812 ms · ticks 11→13 · Push harder.");
    expect(worldRow(entry("model", { purpose: "body", provider: "p", model: "m", ms: 5, asked: 12, error: "timeout" }), 0, name).text).toContain("tokens not reported · 5 ms · ticks 13→13 · error: timeout");
    expect(modelPurpose({ purpose: "narrator" })).toBe("Narrator");
    expect(modelPurpose({ purpose: "tour" })).toBe("Tour storyteller");
    expect(modelPurpose({ purpose: "family" })).toBe("Family message");
  });
});
