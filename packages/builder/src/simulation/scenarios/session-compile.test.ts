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
import { attachCompileWorker, prepareLoadedSession, prepareSession, type CompileCache, type CompileReply, type CompileRequest, type PreparedInput } from "../live/session-compile.ts";

const projects = parseRegistryIndex(registry).entries.filter((entry) => entry.kind !== "behavior" && entry.kind !== "layout" && entry.kind !== "blueprint" && entry.kind !== "population").map((entry) => entryRef(entry));

function workerPair(cache?: CompileCache): { compile(project: Society): Promise<PreparedInput>; close(): void } {
  const { port1: page, port2: worker } = new MessageChannel();
  const port = { onmessage: null as ((event: { data: CompileRequest }) => void) | null, postMessage: (message: CompileReply) => worker.postMessage(message) };
  worker.on("message", (data: CompileRequest) => port.onmessage?.({ data }));
  attachCompileWorker(port, cache);
  const waiting = new Map<number, (prepared: PreparedInput) => void>();
  page.on("message", (data: CompileReply) => { if (data.type === "compiled") waiting.get(data.id)?.(data.prepared); });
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
  const cache: CompileCache = {
    key: async (project) => JSON.stringify(project),
    get: async (key) => kept.get(key) ?? null,
    put: async (key, prepared) => { kept.set(key, structuredClone(prepared)); },
  };
  const worker = workerPair(cache);
  try {
    for (const ref of projects) {
      const project = validateSociety(registryDocument(ref));
      const page = JSON.stringify(prepareSession(project));
      assert.equal(JSON.stringify(await worker.compile(project)), page, ref + " compiled on the worker");
      assert.equal(JSON.stringify(await worker.compile(project)), page, ref + " from the cache");
    }
    assert.ok(kept.size > 0, "the worker kept compiled inputs");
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
    assert.deepEqual(replies, ["layout", "floors", "end", "compiled"]);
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

test("a crowd compiles later: an early ask says nothing is kept and answers without the crowd, then with the kept whole session", async () => {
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
  let id = 0;
  const ask = (project: Society, early: boolean): Promise<{ uncached: boolean; prepared: PreparedInput }> => new Promise((done) => {
    const asked = ++id;
    let uncached = false;
    const take = (data: CompileReply): void => {
      if (data.type === "uncached" && data.id === asked) uncached = true;
      if (data.type === "compiled" && data.id === asked) { page.off("message", take); done({ uncached, prepared: data.prepared }); }
    };
    page.on("message", take);
    page.postMessage({ type: "compile", id: asked, project, early } satisfies CompileRequest);
  });
  try {
    const project = validateSociety(registryDocument("society/amsterdam-ndsm"));
    const whole = prepareSession(project), without = prepareSession(project, false);
    assert.ok(whole.input?.world.includes("cohorts") && !without.input?.world.includes("cohorts"), "only the whole session places the crowd");
    assert.equal(without.crowdLater, true);
    const first = await ask(project, true);
    assert.equal(first.uncached, true, "an early ask says nothing is kept, so the page compiles the whole session alongside");
    assert.equal(JSON.stringify(first.prepared), JSON.stringify(without));
    assert.equal(JSON.stringify((await ask(project, false)).prepared), JSON.stringify(whole));
    const again = await ask(project, true);
    assert.deepEqual([again.uncached, JSON.stringify(again.prepared)], [false, JSON.stringify(whole)], "a kept whole session answers an early ask");
  } finally { page.close(); worker.close(); }
}, 120_000);
