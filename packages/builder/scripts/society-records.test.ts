// What the events console reads of a run: the world record page by page, its model calls without their prompts,
// each LLM body's Mneme and causal ledgers from where it stopped, and one entry whole on request. The last test runs a
// whole society on the scripted test model, so every kind of model call lands in the world record.
import { describe, expect, it, vi } from "vitest";
import type { AgentMindSpec } from "./society-bodies.ts";
import { loadMindModule } from "./mind-payload.ts";
import { startSociety } from "./society-mind.ts";
import { societyModule, type SocietyModule } from "./society-payload.ts";
import { BRIEF, briefEntry, newLines, readRecords, recordAt } from "./society-records.ts";
import type { WorldEntry } from "./society-world.ts";

const entry = (kind: string, fields: Record<string, unknown> = {}): WorldEntry => ({ minute: 0, time: "08:00", tick: 1, kind, ...fields });

describe("records for the events console", () => {
  it("reads only complete new ledger lines and skips torn ones", () => {
    const text = '{"a":1}\n{"b":2}\nnot json\n{"c":';
    const first = newLines(text, 0);
    expect(first.rows).toEqual([{ a: 1 }, { b: 2 }]);
    expect(newLines(text + '3}\n', first.next).rows).toEqual([{ c: 3 }]);
    expect(newLines("{}\n", 99).next).toBe(3);
  });

  it("cuts long text and leaves a model call's prompt out of a page", () => {
    const long = "x".repeat(BRIEF + 50);
    const brief = briefEntry(entry("model", { system: "s", messages: [{ role: "user", content: "p" }], reply: long }));
    expect(brief).not.toHaveProperty("system");
    expect(brief).not.toHaveProperty("messages");
    expect(String(brief["reply"]).length).toBe(BRIEF + 1);
    expect(briefEntry(entry("say", { messages: "kept" }))["messages"]).toBe("kept");
  });

  it("pages the world record and each ledger from a cursor", async () => {
    const record = [entry("wake", { agent: "ada" }), entry("decided", { agent: "ada", text: "rests" })];
    const ledgers: Record<string, string> = { "ada/memory": '{"type":"memory.registered"}\n', "ada/causal": "" };
    const calls: Record<string, unknown>[] = [{ kind: "model", purpose: "body", system: "s" }];
    const source = { record, calls, agents: ["ada"], ledger: async (id: string, name: "memory" | "causal") => ledgers[id + "/" + name] ?? "" };
    const page = await readRecords(source, { world: 0, memory: {}, causal: {} });
    expect(page.world.map((row) => row.at)).toEqual([0, 1]);
    expect(page.calls).toEqual([{ at: 0, entry: { kind: "model", purpose: "body" } }]);
    expect(page.memory).toEqual([{ agent: "ada", event: { type: "memory.registered" } }]);
    expect(page.more).toBe(false);
    record.push(entry("say", { agent: "ada" }));
    ledgers["ada/causal"] = '{"version":"noopolis.causal-event.v1","type":"turn.input.submitted"}\n';
    const next = await readRecords(source, page.cursor);
    expect(next.world.map((row) => row.entry["kind"])).toEqual(["say"]);
    expect(next.memory).toEqual([]);
    expect(next.causal.map((row) => row.event["type"])).toEqual(["turn.input.submitted"]);
    expect(recordAt(record, 2)?.kind).toBe("say");
    expect(recordAt(record, 9)).toBeNull();
  });

  it("records every model call of a run, body turns, narrators, room lines and inner parts, and pages them", async () => {
    const raw = societyModule(await loadMindModule() as unknown as Record<string, unknown>);
    const mind: SocietyModule = { ...raw, openBrowserMemory: (options) => raw.openBrowserMemory({ ...options, ledger: "memory" }) };
    const test = { source: "test", ref: "test", provider: "faux", model: "faux-1" } as const;
    const person = (id: string, name: string, extra: Partial<AgentMindSpec> = {}): AgentMindSpec => ({ id, name, body: "mechanical", rules: "deterministic", voice: false, home: "flat", ...extra });
    const parts = [{ name: "Persona", voice: "Keeps it light." }, { name: "Shadow", voice: "Holds the secret." }];
    const agents = [person("ada", "Ada", { body: "llm" }), person("mara", "Mara", { parts }), person("julian", "Julián", { parts }), person("noor", "Noor", { voice: true })];
    const started = await startSociety(mind, {
      agents, places: [{ id: "flat", name: "The flat", kind: "home" }], models: { ada: test, mara: test, julian: test }, narrator: test, local: null, seed: "rec", beatMs: 5, post: () => undefined,
    });
    started.observe({ time: "10:00", minute: 600, tick: 42, agents: agents.map((a) => ({ id: a.id, place: "flat", moving: false })) });
    // The test model answers at once; a run's first beats bring every kind of call.
    await vi.waitFor(async () => {
      const page = await started.records({ world: 0, memory: {}, causal: {} });
      const purposes = new Set(page.calls.map((row) => row.entry["purpose"]));
      expect([...purposes]).toEqual(expect.arrayContaining(["body", "council", "narrator", "talk"]));
    }, { timeout: 20000, interval: 20 });
    started.stop();
    const page = await started.records({ world: 0, memory: {}, causal: {} });
    expect(page.world.some((row) => row.entry["kind"] === "model")).toBe(false);
    const model = page.calls.find((row) => row.entry["purpose"] === "body");
    expect(model?.entry).toMatchObject({ agent: "ada", provider: "faux", asked: 42, tick: 42 });
    expect(model?.entry).not.toHaveProperty("system");
    const whole = started.record(model?.at ?? -1, "calls");
    expect(whole.run).toBe(page.run);
    expect(typeof whole.entry?.["system"]).toBe("string");
    expect(Array.isArray(whole.entry?.["messages"])).toBe(true);
    expect(page.memory.some((row) => row.agent === "ada")).toBe(true);
    expect(page.causal.some((row) => row.agent === "ada" && row.event["version"] === "noopolis.causal-event.v1")).toBe(true);
  }, 30000);
});
