// The compile worker hands back exactly the input the page would compile: for every registry project, the reply
// that crossed a message port (structured clone, as between a worker and the page), fresh and from the cache, is
// byte-identical to compiling in place. A real-map world's layout goes back before its session, whichever was asked
// first: the page draws the world from the layout and only plays it from the session. A design with a crowd plays
// first without it until the whole session is compiled or kept.
import { test } from "vitest";
import assert from "node:assert/strict";
import { MessageChannel } from "node:worker_threads";
import { entryRef, parseRegistryIndex, validateSociety, type Society } from "@noopolis/model";
import registry from "@noopolis/registry/registry.json" with { type: "json" };
import { registryDocument } from "../catalog/index.ts";
import { amsterdamSociety } from "../cities/index.ts";
import type { CrowdStart } from "../live/crowd-start.ts";
import { prepareLoadedSession, prepareSession, restartSession, type CompileCache, type CompileReply, type CompileRequest, type PreparedInput } from "../live/session-compile.ts";
import { attachCompileWorker } from "../live/session-compile-port.ts";

const projects = parseRegistryIndex(registry).entries.filter((entry) => entry.kind !== "behavior" && entry.kind !== "layout" && entry.kind !== "blueprint" && entry.kind !== "population").map((entry) => entryRef(entry));

function workerPair(cache?: CompileCache): { compile(project: Society): Promise<PreparedInput>; close(): void } {
  const { port1: page, port2: worker } = new MessageChannel();
  const port = { onmessage: null as ((event: { data: CompileRequest }) => void) | null, postMessage: (message: CompileReply) => worker.postMessage(message) };
  worker.on("message", (data: CompileRequest) => port.onmessage?.({ data }));
  attachCompileWorker(port, cache);
  const waiting = new Map<number, (prepared: PreparedInput) => void>();
  page.on("message", (data: CompileReply) => { if (data.type === "compiled") { waiting.get(data.id)?.(data.prepared); waiting.delete(data.id); } });
  let next = 0;
  return {
    compile: (project) => new Promise((done) => {
      const id = ++next;
      waiting.set(id, done);
      page.postMessage({ type: "compile", id, project } satisfies CompileRequest);
    }),
    close: () => { page.close(); worker.close(); },
  };
}

test("a worker's session input is byte-identical to the page's for every registry project, fresh and cached", async () => {
  const kept = new Map<string, PreparedInput>();
  let hits = 0;
  const cache: CompileCache = {
    key: async (project) => JSON.stringify(project),
    get: async (key) => { const found = kept.get(key); if (found) hits++; return found ?? null; },
    put: async (key, prepared) => { kept.set(key, structuredClone(prepared)); },
  };
  const worker = workerPair(cache);
  try {
    for (const ref of projects) {
      const project = validateSociety(registryDocument(ref));
      const page = JSON.stringify(prepareSession(project));
      assert.equal(JSON.stringify(await worker.compile(project)), page, ref + " compiled on the worker");
      const before = hits;
      assert.equal(JSON.stringify(await worker.compile(project)), page, ref + " from the cache");
      assert.equal(hits, before + 1, ref + " reused its compiled input");
      kept.clear();
    }
  } finally { worker.close(); }
}, 300_000);

test("a real map's layout goes back before its session even when the session was asked for first", async () => {
  const { port1: page, port2: worker } = new MessageChannel();
  const port = { onmessage: null as ((event: { data: CompileRequest }) => void) | null, postMessage: (message: CompileReply) => worker.postMessage(message) };
  worker.on("message", (data: CompileRequest) => port.onmessage?.({ data }));
  attachCompileWorker(port);
  const replies: string[] = [];
  const compiled = new Promise<void>((done) => page.on("message", (data: CompileReply) => {
    replies.push(data.type === "laid-out" ? (data.part ? Object.keys(data.part).join() : "end") : data.type);
    if (data.type === "compiled") done();
  }));
  try {
    const project = amsterdamSociety();
    page.postMessage({ type: "compile", id: 1, project } satisfies CompileRequest);
    page.postMessage({ type: "lay-out", id: 2, project } satisfies CompileRequest);
    await compiled;
    assert.deepEqual(replies, ["design,layout", "design,floors", "end", "compiled"]);
  } finally { page.close(); worker.close(); }
}, 120_000);

test("export-only agent settings keep the session key, so editing them keeps the run; a trip changes it", async () => {
  const base = validateSociety(registryDocument("skin/metropolis"));
  const keyOf = async (project: Society): Promise<string | undefined> => (await prepareLoadedSession(validateSociety(project))).key;
  const key = await keyOf(base);
  assert.ok(key);
  const exported = structuredClone(base);
  Object.assign(exported.people[2]!, { runtime: { name: "daimon", options: { engine: "grok" } }, memory: [], soul: "Calm.", role: "Painter",
    execution: { model: { primary: { provider: "openai", name: "gpt-5" } } } });
  assert.equal(await keyOf(exported), key);
  const moved = structuredClone(base);
  moved.people[2]!.trips![0]!.departure = "08:40";
  assert.notEqual(await keyOf(moved), key);
}, 120_000);

test("a crowd compiles later: an early ask answers without the crowd, and each is kept apart", async () => {
  const kept = new Map<string, PreparedInput>();
  const cache: CompileCache = {
    key: async (project) => JSON.stringify(project),
    get: async (key) => kept.get(key) ?? null,
    put: async (key, prepared) => { kept.set(key, structuredClone(prepared)); },
  };
  const { port1: page, port2: worker } = new MessageChannel();
  const port = { onmessage: null as ((event: { data: CompileRequest }) => void) | null, postMessage: (message: CompileReply) => worker.postMessage(message) };
  worker.on("message", (data: CompileRequest) => port.onmessage?.({ data }));
  attachCompileWorker(port, cache);
  let id = 0, clock: CrowdStart | undefined, misses = 0;
  const ask = (project: Society, early: boolean | "if-needed", start?: CrowdStart): Promise<PreparedInput> => new Promise((done) => {
    const asked = ++id;
    const take = (data: CompileReply): void => {
      if (data.type === "uncached") misses++;
      if (data.type === "clock") page.postMessage({ type: "clock", id: data.id, start: clock } satisfies CompileRequest);
      if (data.type === "compiled" && data.id === asked) { page.off("message", take); done(data.prepared); }
    };
    page.on("message", take);
    page.postMessage({ type: "compile", id: asked, project, early, start } satisfies CompileRequest);
  });
  try {
    const project = validateSociety(registryDocument("society/amsterdam-ndsm"));
    const whole = prepareSession(project), without = prepareSession(project, false);
    assert.equal(whole.error, undefined);
    assert.equal(without.error, undefined);
    const earlyTraffic = ["city-drivers", "city-taxis", "delivery-vans"];
    assert.deepEqual(without.input?.cohortIds, earlyTraffic, "only the city's vehicle cohorts run before the population arrives");
    const cohorts = whole.input?.cohortIds ?? [];
    for (const id of ["city-taxis", "delivery-vans"]) assert.ok(cohorts.includes(id));
    for (const id of ["ferry-commuters", "wharf-visitors"]) assert.ok(cohorts.some(name => name === id || name.startsWith(id + "-")), id);
    assert.equal(without.crowdLater, true);
    assert.equal((await ask(project, "if-needed")).crowdLater, true);
    assert.equal(misses, 1, "allow the second worker to start only after checking for a saved session");
    assert.equal(JSON.stringify(await ask(project, true)), JSON.stringify(without), "the session without its crowd");
    assert.equal(JSON.stringify(await ask(project, false)), JSON.stringify(whole));
    assert.equal(kept.size, 2);
    assert.equal(JSON.stringify(await ask(project, "if-needed")), JSON.stringify(whole), "a returning visitor gets the whole cached session first");
    assert.equal(JSON.stringify(await ask(project, true)), JSON.stringify(without), "kept apart from the whole session");
    assert.equal(JSON.stringify(await ask(project, false)), JSON.stringify(whole));
    // The worker asks again as the day opens. The last clock reading wins, even on a slow machine.
    const asked = Date.now();
    clock = { tick: 300, at: asked, rate: 1 / 500 };
    const late = await ask(project, false, { tick: 10, at: asked, rate: 1 / 250 }), from = late.input!.settings.crowdFrom!;
    assert.equal(from, clock.tick, "open on the tick the clock has reached, with no lead");
    assert.equal(JSON.stringify(await ask(project, "if-needed", { from })), JSON.stringify(late), "a reload opens the same session");
    assert.equal(kept.size, 3);
    assert.equal(misses, 1, "a returning visit starts no second compile");
    assert.ok(restartSession(late).key === whole.key, "reset opens the original full day");
  } finally { page.close(); worker.close(); }
}, 120_000);

test("a clock stopped before the first full minute can take its crowd without playing", () => {
  const project = validateSociety(registryDocument("society/amsterdam-ndsm"));
  for (const tick of [1, 4, 5]) {
    const { input } = prepareSession(project, true, { tick, rate: 0, at: Date.now() });
    assert.ok(input && (input.settings.crowdFrom ?? 0) <= tick);
  }
});

test.each(["scene-brewed-awakening", "scene-clank-and-slop", "amsterdam-ndsm"])(
  "%s at real time plays the same whole session as a visit with its crowd from the start", (id) => {
    const project = validateSociety(registryDocument("society/" + id));
    const whole = prepareSession(project);
    assert.ok(whole.input);
    const rate = 1 / (whole.input.minutesPerTick! * 60_000);
    const playing = prepareSession(project, true, { tick: 1, rate, at: Date.now() });
    assert.equal(playing.input?.settings.crowdFrom, undefined);
    assert.ok(playing.key === whole.key);
  });
