import { expect, it, vi } from "vitest";
import { structuredActionSeed } from "./society-action-format.ts";
import { startSociety, WORLD_RECORD } from "./society-mind.ts";
import { auditBehavior, buildBehaviorTrace } from "@noopolis/model";
import type { AgentMindSpec } from "./society-bodies.ts";
import { inFlight } from "./society-talk-bridge.ts";
import { bodyTurns, completedHandling, paceHandling } from "./society-handling-pace.ts";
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
    const verb = kind === "take" || kind === "pick" ? "take" : kind === "hand" || kind === "leave-item" || kind === "return-item" ? "hand" : "use";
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

it("unblocks the world while multiple people finish handling objects", async () => {
  const flight = inFlight(), turns = bodyTurns(flight.track);
  const events: string[] = [];
  const start = (id: string) => turns.run(id, async () => {
    events.push(id + " takes");
    if (await turns.wait(id, 8)) events.push(id + " offers");
    if (await turns.wait(id, 9)) events.push(id + " speaks");
  });
  const a = start("pat"), b = start("alex");
  await flight.idle();
  await expect(start("pat")).rejects.toThrow("Overlapping");
  await turns.run("jo", async () => { events.push("jo sits"); });
  turns.advance(8);
  await flight.idle();
  expect(events).toEqual(["pat takes", "alex takes", "jo sits"]);
  turns.advance(9);
  await flight.idle();
  expect(events.slice(3)).toEqual(["pat offers", "alex offers"]);
  turns.advance(10);
  await flight.idle();
  await Promise.all([a, b]);
  expect(events.slice(5)).toEqual(["pat speaks", "alex speaks"]);
});

it("discards a pending continuation on stop or rewind and releases a failed turn", async () => {
  for (const rewind of [false, true]) {
    const flight = inFlight(), turns = bodyTurns(flight.track);
    let continued: boolean | undefined;
    const actor = turns.run(agent, async () => { continued = await turns.wait(agent, 10); });
    await flight.idle();
    if (rewind) turns.advance(3);
    else turns.close();
    await flight.idle();
    await actor;
    expect(continued).toBe(false);
    expect(await turns.wait(agent, 11)).toBe(false);
  }
  const flight = inFlight(), turns = bodyTurns(flight.track);
  await expect(turns.run(agent, async () => { throw Error("provider failure"); })).rejects.toThrow("provider failure");
  await turns.run(agent, async () => {});
  await flight.idle();
});

it("does not add an extra decision after a completed action", () => {
  for (const kind of ["hand", "take", "leave-item", "pick", "return-item", "bank", "balance"]) {
    const { act, ready } = home();
    act(kind);
    expect(ready(4)).toBeUndefined();
    expect(ready(600)?.source).toBe("routine");
  }
});

it("can still read the earlier controller's explicit handling opportunities", () => {
  const timing = { source: "handling", delaySec: 2, lateSec: 0 };
  const trace = buildBehaviorTrace({ worldEvents: [{ tick: 4, kind: "wake", agent, text: "09:20", timing }], simSecondsPerTick: 1 });
  expect(trace.sense[0]?.timing).toEqual(timing);
});

it("closes a pending continuation at the recording boundary for every provider", async () => {
  for (const source of ["endpoint", "browser", "hosted"] as const) {
    const { world, view } = home();
    const config = { ref: "p", provider: "p", model: "m", source, key: "", baseUrl: "", engine: "webllm" as const };
    let sent = 0;
    const forward = mind.createAssistantMessageEventStream();
    const step = paceHandling(mind, config, world, agent, () => { sent++; return forward; }, async () => false, () => 1);
    const request = (role = "toolResult") => step({ api: "api" }, { messages: [{ role, content: [] }] });
    world.log("wake", { agent });
    world.log("verb", { verb: "take", ok: false, agent });
    expect(await request()).toBe(forward);
    world.log("take", { agent: "diego" });
    world.log("verb", { agent: "diego", verb: "take", ok: true });
    world.log("verb", { agent, verb: "read", ok: true });
    expect(await request()).toBe(forward);
    world.log("take", { agent, item: "phone" });
    world.log("verb", { agent, verb: "take", ok: true, result: "unrelated locale" });
    world.log("say", { agent, text: "Thanks." });
    world.log("verb", { agent, verb: "say", ok: true });
    const done = await (await request()).result?.();
    expect(done).toMatchObject({ skipped: true, stopReason: "stop", api: "api", usage: { totalTokens: 0 } });
    expect(sent).toBe(2);
    expect(await request("user")).toBe(forward);
    world.log("decided", { agent });
    expect(await request()).toBe(forward);
    world.log("wake", { agent });
    world.log("balance", { agent, thing: "phone" });
    world.log("verb", { agent, verb: "use", ok: true });
    expect(await (await request()).result?.()).toMatchObject({ skipped: true });
    view.tick = 1;
    expect(await request()).toBe(forward);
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

type Call = { name: string; arguments: Record<string, string> };
type Place = Parameters<typeof startSociety>[1]["places"][number];

/** Runs one resident on a clock of one second per tick, answering each model request with the next call. */
async function live(calls: readonly Call[], place: string, places: Place[], items: NonNullable<AgentMindSpec["items"]>) {
  const seeds: number[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    seeds.push((JSON.parse(String(init.body)) as { seed: number }).seed);
    const content = JSON.stringify(calls[Math.min(seeds.length, calls.length) - 1]);
    return Response.json({ choices: [{ message: { role: "assistant", content } }] });
  });
  const memory = { ...mind, openBrowserMemory: (opts: Parameters<typeof mind.openBrowserMemory>[0]) =>
    mind.openBrowserMemory({ ...opts, ledger: "memory" }) };
  try {
    const run = await startSociety(memory, {
      agents: [{ id: "p", name: "Pat", body: "llm", rules: "deterministic", voice: false, home: "flat", day: [{ at: 540, to: "shop" }], items }],
      places,
      models: { p: { source: "endpoint", ref: "test", provider: "local", model: "test", baseUrl: "https://example.invalid",
        key: "", structuredActions: { seed: "case" } } },
      narrator: null, local: null, seed: "case", beatMs: 0, post() {},
    });
    try {
      for (let tick = 0; tick < 600 && seeds.length < calls.length; tick++) {
        run.observe({ time: "09:00", minute: 540, day: 0, tick, simTimeSec: 32400 + tick, simSecondsPerTick: 1, agents: [{ id: "p", place, moving: false }] });
        if (tick) run.step();
        await run.idle();
      }
      await run.idle(true);
      const log = (await run.files()).find(f => f.path === WORLD_RECORD)?.text ?? "";
      const rows = log.trim().split("\n").map(line => JSON.parse(line) as { kind: string; tick: number; round: number; item?: string });
      const holds = (label: string) => rows.filter(e => e.kind === "verb").map(e => run.holding("p", e.tick)?.holding.items.some(i => i.label === label));
      return { rows, seeds, holds };
    } finally { run.stop(); }
  } finally { vi.unstubAllGlobals(); }
}
const flat: Place = { id: "flat", name: "Home", kind: "home" };

it("preserves the same decision and request numbers while putting down a book and picking it back up", async () => {
  const { rows, seeds, holds } = await live([{ name: "hand", arguments: { item: "book", to: "here" } }, { name: "take", arguments: { item: "book" } }],
    "flat", [flat, { id: "shop", name: "Market", kind: "shop" }], [{ id: "book", label: "book", kind: "tool", count: 1 }]);
  const acts = rows.filter(e => e.kind === "verb");
  expect(acts).toMatchObject([{ verb: "hand", ok: true }, { verb: "take", ok: true }]);
  expect(rows.filter(e => e.kind === "wake")).toHaveLength(1);
  expect(rows.filter(e => e.kind === "decided")).toHaveLength(1);
  expect(acts[1]?.tick).toBe((acts[0]?.tick ?? Infinity) + 1);
  expect(acts.map(e => structuredActionSeed("case/p", e.round))).toEqual(seeds);
  expect(holds("book")).toEqual([false, true]);
}, 30_000);

it("takes a second to swap one carton for another at the shelf", async () => {
  const milk = "La Serenísima whole milk", other = "Día house milk";
  const { rows } = await live([
    // Walking leaves only talk or wait. Taking a product ends a decision, so the swap is the next one.
    { name: "go", arguments: { to: "dairy cold case" } }, { name: "wait", arguments: {} }, { name: "take", arguments: { item: milk } },
    { name: "hand", arguments: { item: milk, to: "shelf" } }, { name: "take", arguments: { item: other } },
  ], "shop", [flat, { id: "shop", name: "Market", kind: "shop", label: "grocery" }], []);
  const shelf = rows.filter(e => e.kind === "pick" || e.kind === "return-item");
  expect(shelf).toMatchObject([{ kind: "pick", item: milk }, { kind: "return-item", item: milk }, { kind: "pick", item: other }]);
  expect(shelf[2]?.tick).toBe((shelf[1]?.tick ?? Infinity) + 1);
  expect(rows.slice(rows.findIndex(e => e.kind === "return-item")).filter(e => e.kind === "wake")).toEqual([]);
  const { summary } = auditBehavior(buildBehaviorTrace({ worldEvents: rows, simSecondsPerTick: 1 })).actions.handlingRounds;
  expect(summary).toMatchObject({ confirmed: 3, multiple: 0 });
}, 30_000);
