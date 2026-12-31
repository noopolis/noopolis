import { expect, it, vi } from "vitest";
import { structuredActionSeed } from "./society-action-format.ts";
import { startSociety, WORLD_RECORD } from "./society-mind.ts";
import { buildBehaviorTrace } from "@noopolis/model";
import { completedHandling, paceHandling } from "./society-handling-pace.ts";
import { mind, setup } from "./society-autonomy-fixture.ts";

const agent = "lucia";

function home() {
  const { world, view, where, autonomy } = setup();
  for (const id of ["diego", "alma"]) where[id] = { place: "shop", moving: false };
  world.of(agent).spot = "kitchen";
  view.simTimeSec = 0;
  const act = (kind: string, ok = true, extra?: string) => {
    const start = world.record.length;
    if (ok) world.log(kind, { agent, ...(kind === "bank" && { to: "person", party: "a", action: "transfer 10 to Paul" }) });
    const verb = kind === "take" ? "take" : kind === "hand" || kind === "leave-item" ? "hand" : "use";
    world.log("verb", { agent, verb, ok, round: 1 });
    if (extra) world.log(extra, { agent });
    autonomy.recordTurn(agent, view.simTimeSec ?? 0, world.record.slice(start), undefined, false);
  };
  const ready = (t: number) => {
    view.simTimeSec = t;
    return autonomy.selectWakes(t, new Set()).some(a => a.id === agent) ? autonomy.wakeTiming(agent, t) : undefined;
  };
  return { world, view, autonomy, ready, act };
}

it.each(["take", "leave-item", "hand", "balance", "bank"])("permits one new look after %s without continuing the action or starting a loop", kind => {
  const { world, ready, act } = home();
  act(kind);
  const before = world.record.length;
  expect(ready(0)).toBeUndefined();
  const next = ready(4);
  expect(next?.source).toBe("handling");
  expect(world.record.slice(before).some(e => e.kind === "verb")).toBe(false);
  if (next?.source !== "handling") throw Error("missing timing");
  expect(next.delaySec + next.lateSec).toBe(4);
  expect(next.delaySec).toBeGreaterThanOrEqual(1);
  const trace = buildBehaviorTrace({ worldEvents: [{ tick: 4, kind: "wake", agent, text: "09:20", timing: next }], simSecondsPerTick: 1 });
  expect(trace.sense[0]?.timing).toEqual(next);
  act(kind);
  expect(ready(12)).toBeUndefined();
  expect(ready(600)?.source).toBe("routine");
});

it("respects a simultaneous choice to wait, speak or go and does not reschedule unrelated receipts", () => {
  for (const event of ["wait", "go", "phone-draft", "say", "spot"]) {
    const { act, ready } = home();
    act("take", true, event);
    expect(ready(6)?.source).not.toBe("handling");
  }
  for (const event of ["used", "pick", "read", "dress"]) {
    const { act, ready } = home();
    act(event);
    expect(ready(6)?.source).not.toBe("handling");
  }
});

it("stops before a second model call when the same body has just acted, across real provider paths", async () => {
  for (const source of ["endpoint", "browser", "hosted"] as const) {
    const { world, view } = home();
    const config = { ref: "p", provider: "p", model: "m", source, key: "", baseUrl: "", engine: "webllm" as const };
    let sent = 0;
    const forward = mind.createAssistantMessageEventStream();
    const step = paceHandling(mind, config, world, agent, () => { sent++; return forward; });
    const request = (role = "toolResult") => step({ api: "api" }, { messages: [{ role, content: [] }] });
    world.log("wake", { agent });
    world.log("verb", { verb: "take", ok: false, agent });
    expect(request()).toBe(forward);
    world.log("take", { agent: "diego" });
    world.log("verb", { agent: "diego", verb: "take", ok: true });
    world.log("verb", { agent, verb: "read", ok: true });
    expect(request()).toBe(forward);
    world.log("take", { agent, item: "phone" });
    world.log("verb", { agent, verb: "take", ok: true, result: "unrelated locale" });
    world.log("say", { agent, text: "Thanks." });
    world.log("verb", { agent, verb: "say", ok: true });
    const done = await request().result?.();
    expect(done).toMatchObject({ skipped: true, stopReason: "stop", api: "api", usage: { totalTokens: 0 } });
    expect(sent).toBe(2);
    expect(request("user")).toBe(forward);
    world.log("decided", { agent });
    expect(request()).toBe(forward);
    world.log("wake", { agent });
    world.log("balance", { agent, thing: "phone" });
    world.log("verb", { agent, verb: "use", ok: true });
    expect(await request().result?.()).toMatchObject({ skipped: true });
    view.tick = 1;
    expect(request()).toBe(forward);
  }
});

it("keeps failed attempts and delayed receipts out of the completion signal", () => {
  const { world } = home();
  world.log("balance", { agent });
  world.log("verb", { agent, verb: "use", ok: false });
  world.log("verb", { agent, verb: "use", ok: true });
  world.log("bank", { agent, to: "person", action: "wage" });
  world.log("verb", { agent, verb: "use", ok: true });
  world.log("take", { agent });
  world.log("verb", { agent, verb: "hand", ok: true });
  expect(completedHandling(world.record.filter(e => e.agent === agent))).toBe(false);
});

it("ties each live structured request seed to its real receipt after the body ends a decision locally", async () => {
  const seeds: number[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    seeds.push((JSON.parse(String(init.body)) as { seed: number }).seed);
    const content = JSON.stringify(seeds.length === 1
      ? { name: "hand", arguments: { item: "book", to: "here" } }
      : { name: "take", arguments: { item: "book" } });
    return Response.json({ choices: [{ message: { role: "assistant", content } }] });
  });
  const memory = { ...mind, openBrowserMemory: (opts: Parameters<typeof mind.openBrowserMemory>[0]) =>
    mind.openBrowserMemory({ ...opts, ledger: "memory" }) };
  try {
    const run = await startSociety(memory, {
      agents: [{ id: "p", name: "Pat", body: "llm", rules: "deterministic", voice: false, home: "flat", day: [{ at: 540, to: "shop" }],
        items: [{ id: "book", label: "book", kind: "tool", count: 1 }] }],
      places: [{ id: "flat", name: "Home", kind: "home" }, { id: "shop", name: "Market", kind: "shop" }],
      models: { p: { source: "endpoint", ref: "test", provider: "local", model: "test", baseUrl: "https://example.invalid",
        key: "", structuredActions: { seed: "case" } } },
      narrator: null, local: null, seed: "case", beatMs: 0, post() {},
    });
    try {
      for (let tick = 0; tick < 60 && seeds.length < 2; tick++) {
        run.observe({ time: "09:00", minute: 540, day: 0, tick, simTimeSec: 32400 + tick, agents: [{ id: "p", place: "flat", moving: false }] });
        if (tick) run.step();
        await run.idle();
      }
      const log = (await run.files()).find(f => f.path === WORLD_RECORD)?.text ?? "";
      const rows = log.trim().split("\n").map(line => JSON.parse(line) as { kind: string; tick: number; round: number });
      const acts = rows.filter(e => e.kind === "verb");
      expect(acts).toMatchObject([{ verb: "hand", ok: true }, { verb: "take", ok: true }]);
      expect(acts[1]?.tick).toBeGreaterThan(acts[0]?.tick ?? Infinity);
      expect(acts.map(e => structuredActionSeed("case/p", e.round))).toEqual(seeds);
    } finally { run.stop(); }
  } finally { vi.unstubAllGlobals(); }
}, 30_000);
