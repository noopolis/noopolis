import { emptySociety } from "@noopolis/model";
import { expect, test, vi } from "vitest";
import { type CompilePort, type CompileReply, type CompileRequest } from "./session-compile.ts";
import { attachCompileWorker } from "./session-compile-port.ts";
import type { SessionInput } from "./live-types.ts";
import { compileSession, layOutWorld } from "./session-compiler.ts";

vi.mock("../../worlds/contract/index.ts", () => ({
  chooseCityData() {}, detailedCityData: () => false, loadStreetData: async () => {}, streetLayoutParts: () => [],
  offlineStreetData: () => ({ city: "town", text: "{}" }), streetLayoutHeavy: () => true,
}));

test("the compiler delivers the input before the cache write but becomes idle only after it", async () => {
  let save!: () => void, send!: () => void;
  const saved = new Promise<void>(done => { save = done; }), sent = new Promise<void>(done => { send = done; });
  const messages: string[] = [];
  const port: CompilePort = { onmessage: null, postMessage(message) {
    messages.push(message.type);
    if (message.type === "compiled") send();
  } };
  attachCompileWorker(port, { key: async () => "town", get: async () => null, put: () => saved });
  port.onmessage!({ data: { type: "compile", id: 1, project: emptySociety("Town") } });
  await sent;
  expect(messages).toEqual(["compiled"]);
  save();
  await vi.waitFor(() => expect(messages).toEqual(["compiled", "idle"]));
});

test("the layout worker can answer before loading session compilation code", async () => {
  const loadPreparation = vi.fn(() => import("./session-compile.ts"));
  const messages: CompileReply[] = [];
  const port: CompilePort = { onmessage: null, postMessage: (message) => { messages.push(message); } };
  attachCompileWorker(port, undefined, loadPreparation);
  const project = emptySociety("Town");
  port.onmessage!({ data: { type: "lay-out", id: 1, project } });
  await vi.waitFor(() => expect(messages).toEqual([{ type: "laid-out", id: 1 }, { type: "idle" }]));
  expect(loadPreparation).not.toHaveBeenCalled();
  port.onmessage!({ data: { type: "compile", id: 2, project } });
  await vi.waitFor(() => expect(messages).toContainEqual({ type: "compiled", id: 2, prepared: {} }));
  expect(loadPreparation).toHaveBeenCalledOnce();
});

function workerHarness() {
  const start = vi.fn();
  const workers: LocalWorker[] = [];
  class LocalWorker {
    onmessage?: (event: { data: CompileReply }) => void;
    requests: CompileRequest[] = [];
    terminate = vi.fn();
    onerror?: (event: Event) => void;
    constructor() { start(); workers.push(this); }
    fail() { this.onerror!(new Event("error")); }
    get compileId() { return this.requests.find(r => r.type === "compile")!.id; }
    complete() {
      this.send({ type: "compiled", id: this.compileId, prepared: {} });
      this.send({ type: "idle" });
    }
    postMessage(data: CompileRequest) { this.requests.push(data); }
    send(data: CompileReply) { this.onmessage!({ data }); }
  }
  vi.stubGlobal("Worker", LocalWorker);
  return { workers, start };
}

test("idle compilers release maps and restart, keeping queued layout and compile work alive", async () => {
  const { workers } = workerHarness();
  try {
    const project = emptySociety("Town");
    const first = compileSession(project), worker = workers[0]!;
    const compile = worker.requests.find(r => r.type === "compile")!;
    worker.send({ type: "idle" });
    expect(worker.terminate).not.toHaveBeenCalled();
    worker.send({ type: "compiled", id: compile.id, prepared: {} });
    await first;
    const layout = layOutWorld(project, false);
    const plan = worker.requests.find(r => r.type === "lay-out")!;
    worker.send({ type: "idle" });
    expect(worker.terminate).not.toHaveBeenCalled();
    worker.send({ type: "laid-out", id: plan.id });
    await layout;
    worker.send({ type: "idle" });
    expect(worker.terminate).toHaveBeenCalledOnce();
    const second = compileSession(project), next = workers[1]!;
    worker.fail();
    worker.send({ type: "idle" });
    expect(next.terminate).not.toHaveBeenCalled();
    expect(next.requests.map(r => r.type)).toEqual(["city-map", "compile"]);
    next.send({ type: "compiled", id: next.requests.find(r => r.type === "compile")!.id, prepared: {} });
    await second;
    next.send({ type: "idle" });
    expect(next.terminate).toHaveBeenCalledOnce();
  } finally { vi.unstubAllGlobals(); }
});

test("a worker that laid a world out stays for the compile that follows, and leaves when none comes", async () => {
  vi.resetModules();
  vi.useFakeTimers();
  const { compileSession: compile, layOutWorld: layOut } = await import("./session-compiler.ts");
  const { workers } = workerHarness();
  const open = async () => {
    const layout = layOut(emptySociety("Town"), false), worker = workers.at(-1)!;
    worker.send({ type: "laid-out", id: worker.requests.find(r => r.type === "lay-out")!.id });
    await layout;
    worker.send({ type: "idle" });
    expect(worker.terminate).not.toHaveBeenCalled();
    return worker;
  };
  try {
    let painted!: () => void;
    const picture = new Promise<void>(done => { painted = done; });
    const first = await open(), compiling = compile(emptySociety("Town"), undefined, undefined, false, picture);
    expect(workers).toHaveLength(1);
    vi.advanceTimersByTime(10_000);
    expect(first.terminate).not.toHaveBeenCalled();
    expect(first.requests.map(request => request.type)).not.toContain("compile");
    painted();
    await picture;
    first.complete();
    await compiling;
    expect(first.terminate).toHaveBeenCalledOnce();
    const second = await open();
    vi.advanceTimersByTime(10_000);
    expect(second.terminate).toHaveBeenCalledOnce();
  } finally { vi.useRealTimers(); vi.unstubAllGlobals(); }
});

test("the page can release its compiler while the crowd still awaits a fresh clock", async () => {
  const { workers } = workerHarness();
  try {
    const project = Object.assign(emptySociety("Town"), { population: {}, worldFiles: { Simfile: "town" } });
    const early = vi.fn();
    let tick = 4;
    const pending = compileSession(project, early, () => ({ tick, at: 0, rate: 1 }));
    const first = workers[0]!;
    first.send({ type: "uncached", id: first.compileId });
    const crowd = workers[1]!;
    first.send({ type: "compiled", id: first.compileId, prepared: { crowdLater: true, input: {} as SessionInput } });
    first.send({ type: "idle" });
    await Promise.resolve();
    expect(early).toHaveBeenCalledOnce();
    expect(first.terminate).toHaveBeenCalledOnce();
    tick = 19;
    crowd.send({ type: "clock", id: crowd.compileId });
    expect(crowd.requests.at(-1)).toEqual({ type: "clock", id: crowd.compileId, start: { tick, at: 0, rate: 1 } });
    crowd.send({ type: "idle" });
    expect(crowd.terminate).not.toHaveBeenCalled();
    crowd.complete();
    await expect(pending).resolves.toEqual({});
    expect(crowd.terminate).toHaveBeenCalledOnce();
  } finally { vi.unstubAllGlobals(); }
});

test.each(["constructor", "error"])("one recovery after a working compiler fails on restart (%s)", async mode => {
  vi.resetModules();
  const { compileSession: compile } = await import("./session-compiler.ts");
  const { workers, start } = workerHarness();
  try {
    const project = emptySociety("Town");
    const succeed = async () => {
      const index = workers.length, result = compile(project);
      expect(workers).toHaveLength(index + 1);
      const worker = workers[index]!;
      expect(worker.requests.map(r => r.type)).toEqual(["city-map", "compile"]);
      worker.complete();
      await result;
      expect(worker.terminate).toHaveBeenCalledOnce();
    };
    const fail = async () => {
      if (mode === "constructor") start.mockImplementationOnce(() => { throw Error("offline"); });
      const result = compile(project);
      if (mode === "error") workers.at(-1)!.fail();
      await expect(result).resolves.toEqual({});
    };
    await succeed();
    await fail();
    await succeed();
    await fail();
    await fail();
    expect(start).toHaveBeenCalledTimes(5);
    await expect(compile(project)).resolves.toEqual({});
    expect(start).toHaveBeenCalledTimes(5);
  } finally { vi.unstubAllGlobals(); }
});

test("no worker compiles in place without retrying", async () => {
  vi.resetModules();
  vi.stubGlobal("Worker", undefined);
  try {
    const { compileSession: compile } = await import("./session-compiler.ts");
    await expect(compile(emptySociety("Town"))).resolves.toEqual({});
    const { start } = workerHarness();
    await expect(compile(emptySociety("Town"))).resolves.toEqual({});
    expect(start).not.toHaveBeenCalled();
  } finally { vi.unstubAllGlobals(); }
});

test.each(["complete", "abort", "failed put"])("cache eviction reads only keys and waits for %s", async mode => {
  vi.resetModules();
  const request = <T>(result: T) => {
    const reply = { result, onsuccess: null as (() => void) | null };
    queueMicrotask(() => reply.onsuccess?.());
    return reply;
  };
  const keys = Array.from({ length: 14 }, (_, i) => String(i)), remove = vi.fn();
  const failed = { error: Error("aborted"), onerror: null as (() => void) | null };
  const index = vi.fn(() => ({ getAllKeys: () => mode === "failed put" ? failed : request(keys) }));
  const tx = {
    objectStore: () => ({ put: () => request("town"), index, delete: remove }),
    onabort: null as (() => void) | null,
    oncomplete: null as (() => void) | null,
  };
  vi.stubGlobal("indexedDB", { open: () => request({ transaction: () => tx }) });
  try {
    const { cacheSession } = await import("./session-cache.ts");
    const done = vi.fn();
    const writing = cacheSession("town", { input: {} as SessionInput }).then(done);
    if (mode === "failed put") {
      // A failed put aborts the next pending request before the transaction abort event.
      await vi.waitFor(() => expect(index).toHaveBeenCalledOnce());
      failed.onerror?.();
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(remove).not.toHaveBeenCalled();
    } else await vi.waitFor(() => expect(remove.mock.calls).toEqual([["0"], ["1"]]));
    expect(index).toHaveBeenCalledWith("at");
    expect(done).not.toHaveBeenCalled();
    if (mode === "complete") tx.oncomplete!(); else tx.onabort!();
    await writing;
    expect(done).toHaveBeenCalledOnce();
  } finally { vi.unstubAllGlobals(); }
});
