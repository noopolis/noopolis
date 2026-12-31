import { emptySociety } from "@noopolis/model";
import { expect, test, vi } from "vitest";
import { attachCompileWorker, type CompilePort, type CompileReply, type CompileRequest } from "./session-compile.ts";
import type { SessionInput } from "./live-types.ts";
import { compileSession, layOutWorld } from "./session-compiler.ts";

vi.mock("../../worlds/contract/index.ts", () => ({
  chooseCityData() {}, detailedCityData: () => false, loadStreetData: async () => {},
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

test("idle compilers release maps and restart, keeping queued layout and compile work alive", async () => {
  const workers: LocalWorker[] = [];
  class LocalWorker {
    onmessage?: (event: { data: CompileReply }) => void;
    requests: CompileRequest[] = [];
    terminate = vi.fn();
    constructor() { workers.push(this); }
    postMessage(data: CompileRequest) { this.requests.push(data); }
    send(data: CompileReply) { this.onmessage!({ data }); }
  }
  vi.stubGlobal("Worker", LocalWorker);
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
    expect(next.requests.map(r => r.type)).toEqual(["city-map", "compile"]);
    next.send({ type: "compiled", id: next.requests.find(r => r.type === "compile")!.id, prepared: {} });
    await second;
    next.send({ type: "idle" });
    expect(next.terminate).toHaveBeenCalledOnce();
  } finally { vi.unstubAllGlobals(); }
});

test("cache eviction uses only the oldest keys and waits for the transaction to commit", async () => {
  const request = <T>(result: T) => {
    const reply = { result, onsuccess: null as (() => void) | null };
    queueMicrotask(() => reply.onsuccess?.());
    return reply;
  };
  const keys = Array.from({ length: 14 }, (_, i) => String(i)), remove = vi.fn();
  const index = vi.fn(() => ({ getAllKeys: () => request(keys) }));
  const tx = {
    objectStore: () => ({ put: () => request("town"), index, delete: remove }),
    oncomplete: null as (() => void) | null,
  };
  vi.stubGlobal("indexedDB", { open: () => request({ transaction: () => tx }) });
  try {
    const { cacheSession } = await import("./session-cache.ts");
    const done = vi.fn();
    const writing = cacheSession("town", { input: {} as SessionInput }).then(done);
    await vi.waitFor(() => expect(remove.mock.calls).toEqual([["0"], ["1"]]));
    expect(index).toHaveBeenCalledWith("at");
    expect(done).not.toHaveBeenCalled();
    tx.oncomplete!();
    await writing;
    expect(done).toHaveBeenCalledOnce();
  } finally { vi.unstubAllGlobals(); }
});
