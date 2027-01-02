import { expect, it, vi } from "vitest";
import { auditBehavior, buildBehaviorTrace } from "@noopolis/model";
import { mind } from "./society-autonomy-fixture.ts";
import { startSociety, WORLD_RECORD } from "./society-mind.ts";
import { REVIEW_SPEECH } from "./society-turn-evidence.ts";

const call = (id: string, name: string, args: Record<string, string>) =>
  ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });

it("returns the actual refusal before anyone can hear precomposed speech in a live session", async () => {
  const requests: string[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    requests.push(String(init.body));
    const tool_calls = requests.length === 1
      ? [call("a", "take", { item: "umbrella" }), call("b", "say", { text: "I have the umbrella." })]
      : [call("c", "say", { text: "Can't find it." })];
    return Response.json({ choices: [{ message: { role: "assistant", content: "", tool_calls } }] });
  });
  const memory = { ...mind, openBrowserMemory: (opts: Parameters<typeof mind.openBrowserMemory>[0]) =>
    mind.openBrowserMemory({ ...opts, ledger: "memory" }) };
  try {
    const run = await startSociety(memory, {
      agents: [{ id: "p", name: "Pat", body: "llm", rules: "deterministic", voice: false, home: "flat", day: [{ at: 540, to: "shop" }] }],
      places: [{ id: "flat", name: "Home", kind: "home" }, { id: "shop", name: "Market", kind: "shop" }],
      models: { p: { source: "endpoint", ref: "test", provider: "local", model: "test", baseUrl: "https://example.invalid", key: "" } },
      narrator: null, local: null, seed: "refusal", beatMs: 0, post() {},
    });
    try {
      for (let tick = 0; tick < 30 && !requests.length; tick++) {
        run.observe({ time: "09:00", minute: 540, day: 0, tick, simTimeSec: 32400 + tick, agents: [{ id: "p", place: "flat", moving: false }] });
        if (tick) run.step();
        await run.idle();
      }
      const log = (await run.files()).find(f => f.path === WORLD_RECORD)?.text ?? "";
      expect(requests).toHaveLength(2);
      expect(requests[1]).toContain(REVIEW_SPEECH);
      expect(log).not.toContain("I have the umbrella.");
      const worldEvents = log.trim().split("\n").map(line => JSON.parse(line) as Record<string, unknown>);
      expect(worldEvents.filter(e => e.kind === "reconsider")).toHaveLength(1);
      expect(worldEvents.filter(e => e.kind === "verb")).toMatchObject([{ verb: "take", ok: false }, { verb: "say", ok: true }]);
      const trace = buildBehaviorTrace({ worldEvents, durationSec: 30, simSecondsPerTick: 1 });
      expect(trace.speech.map(s => s.text)).toEqual(["Can't find it."]);
      expect(auditBehavior(trace).decisions).toMatchObject({ reconsidered: 1, total: 1, unresolved: [] });
    } finally { run.stop(); }
  } finally { vi.unstubAllGlobals(); }
}, 30000);

it("delivers a city refusal to the next decision exactly once and allows a retry", async () => {
  const requests: string[] = [], ids: string[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    requests.push(String(init.body));
    const tool_calls = [call("m" + requests.length, "go", { to: "Market" })];
    return Response.json({ choices: [{ message: { role: "assistant", content: "", tool_calls } }] });
  });
  const memory = { ...mind, openBrowserMemory: (opts: Parameters<typeof mind.openBrowserMemory>[0]) =>
    mind.openBrowserMemory({ ...opts, ledger: "memory" }) };
  try {
    const run = await startSociety(memory, {
      agents: [{ id: "p", name: "Pat", body: "llm", rules: "deterministic", voice: false, home: "flat", day: [{ at: 540, to: "shop" }] }],
      places: [{ id: "flat", name: "Home", kind: "home" }, { id: "shop", name: "Market", kind: "shop" }],
      models: { p: { source: "endpoint", ref: "test", provider: "local", model: "test", baseUrl: "https://example.invalid", key: "" } },
      narrator: null, local: null, seed: "refusal", beatMs: 0,
      post(event) { if (event.kind === "act" && event.go) ids.push(event.go.act_id); },
    });
    try {
      let accepted = false;
      for (let tick = 0; tick < 40 && !accepted; tick++) {
        const [first, retry] = ids;
        const travel = [{ actId: "mind-unrelated", accepted: false },
          ...(first ? [{ actId: first, accepted: false, code: "unreachable" }] : []),
          ...(retry ? [{ actId: retry, accepted: true }] : [])];
        accepted = !!retry;
        run.observe({ time: "09:00", minute: 540, day: 0, tick, simTimeSec: 32400 + tick, travel,
          agents: [accepted ? { id: "p", moving: true, to: "shop" } : { id: "p", place: "flat", moving: false }] });
        if (tick) run.step();
        await run.idle();
      }
      const log = (await run.files()).find(f => f.path === WORLD_RECORD)?.text ?? "";
      const worldEvents = log.trim().split("\n").map(line => JSON.parse(line) as Record<string, unknown>);
      const t = buildBehaviorTrace({ worldEvents, durationSec: 40, simSecondsPerTick: 1 });
      expect(requests[1]).toContain("You couldn't reach Market that way.");
      expect(new Set(ids).size).toBe(2);
      expect(auditBehavior(t).actions.trips.summary).toMatchObject({ submitted: 2, rejected: 1, accepted: 1, unknown: 0 });
      expect(t.state.filter(s => s.kind === "go").map(s => s.place)).toEqual(["shop"]);
      expect(log).not.toContain("mind-unrelated");
    } finally { run.stop(); }
  } finally { vi.unstubAllGlobals(); }
}, 30_000);
