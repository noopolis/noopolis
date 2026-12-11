import { expect, it, vi } from "vitest";
import { installModel, isModelCached } from "./local-models.ts";

it("releases all pending requests when a worker stops and starts a fresh worker on retry", async () => {
  const workers: ModelWorker[] = [];
  class ModelWorker extends EventTarget {
    request = 0;
    terminate = vi.fn();
    constructor() { super(); workers.push(this); }
    postMessage({ id }: { id: number }): void { this.request = id; }
  }
  vi.stubGlobal("Worker", ModelWorker);
  try {
    const model = { engine: "transformers", model: "small", kind: "chat" } as const;
    const pending = Promise.allSettled([installModel(model, () => undefined), isModelCached(model)]);
    workers[0]?.dispatchEvent(new Event("error"));
    expect(workers[0]?.terminate).toHaveBeenCalledOnce();
    expect((await pending).map((p) => p.status)).toEqual(["rejected", "rejected"]);
    const retry = installModel(model, () => undefined);
    const next = workers[1];
    expect(next).toBeDefined();
    next?.dispatchEvent(new MessageEvent("message", { data: { id: next.request, ok: true, value: true } }));
    await expect(retry).resolves.toBe(true);
  } finally { vi.unstubAllGlobals(); }
});
