// The page's side of the in-browser models. One worker holds both engines (Transformers.js and WebLLM) and loads
// each only when one of its models is installed or used, so neither ever reaches the page's own bundle. A mind run
// talks to the same worker through a message port, so a model loads once for the page and every society.
import type { BrowserEngine, ModelKind } from "./model-providers.ts";

export interface LocalModel { engine: BrowserEngine; model: string; kind: ModelKind; dtype?: string | undefined }
export interface InstallProgress { loaded: number; total: number; text: string }
export interface GpuSupport { webgpu: boolean; f16: boolean; reason: string }

type Reply = { id: number; ok?: boolean; value?: unknown; error?: string; unavailable?: boolean; progress?: InstallProgress };
/** Why no browser model can run: its engine did not load, as in the offline file without a network. */
export const MODELS_UNAVAILABLE = "Browser models are unavailable: their engine did not load. They need a network connection.";

let worker: Worker | null = null;
let asked = 0;
const waiting = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void; progress?: ((progress: InstallProgress) => void) | undefined }>();

function modelsWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL("../../../scripts/local-models-worker.ts", import.meta.url), { type: "module", name: "local-models" });
  const active = worker;
  active.addEventListener("error", () => {
    if (worker !== active) return;
    active.terminate();
    worker = null;
    for (const pending of waiting.values()) pending.reject(Error("The model worker stopped."));
    waiting.clear();
  });
  worker.addEventListener("message", (event: MessageEvent<Reply>) => {
    const reply = event.data;
    const pending = waiting.get(reply.id);
    if (!pending) return;
    if (reply.progress) { pending.progress?.(reply.progress); return; }
    waiting.delete(reply.id);
    if (reply.ok) pending.resolve(reply.value);
    else pending.reject(Error(reply.unavailable ? MODELS_UNAVAILABLE : reply.error ?? "The model worker failed."));
  });
  return worker;
}

function ask(request: object, progress?: (progress: InstallProgress) => void): Promise<unknown> {
  asked += 1;
  const id = asked;
  return new Promise((resolve, reject) => {
    modelsWorker().postMessage({ ...request, id });
    waiting.set(id, { resolve, reject, progress });
  });
}

/** Downloads a model into this browser's cache and loads it once to prove it runs. */
export const installModel = (model: LocalModel, progress: (progress: InstallProgress) => void): Promise<unknown> =>
  ask({ op: "install", ...model }, progress);

/** Downloads a model into this browser's cache without loading it: no GPU work, so it may run while the world draws. */
export const fetchModel = (model: LocalModel, progress: (progress: InstallProgress) => void = () => {}): Promise<unknown> =>
  ask({ op: "fetch", ...model }, progress);

export const removeModel = (model: LocalModel): Promise<unknown> => ask({ op: "remove", ...model });

export const isModelCached = async (model: LocalModel): Promise<boolean> => (await ask({ op: "cached", ...model })) === true;

/** One chat turn on a browser model, at most `maxTokens` long. */
export const chatLocal = (model: LocalModel, messages: readonly { role: "system" | "user" | "assistant"; content: string }[], maxTokens: number): Promise<unknown> =>
  ask({ op: "chat", ...model, messages, maxTokens });

/** A chat reply on a browser model with its tokens, when the engine reports them. */
export interface LocalSaid { text: string; tokens?: { input: number; output: number; total: number } | undefined }

/** One chat turn on a browser model with the tokens it used. */
export const chatLocalUsed = async (model: LocalModel, messages: readonly { role: "system" | "user" | "assistant"; content: string }[],
  maxTokens: number): Promise<LocalSaid> => {
  const said = await ask({ op: "chat", ...model, messages, maxTokens, usage: true });
  const text = said && typeof said === "object" && "text" in said && typeof said.text === "string" ? said.text : "";
  const tokens = said && typeof said === "object" && "tokens" in said ? said.tokens as LocalSaid["tokens"] : undefined;
  return { text, ...(tokens && { tokens }) };
};

/** A port a mind worker uses to run chat turns on the browser models. */
export function localModelsPort(): MessagePort {
  const channel = new MessageChannel();
  modelsWorker().postMessage({ op: "connect", id: 0 }, [channel.port1]);
  return channel.port2;
}

/** Whether this browser can run models on the GPU. Without WebGPU, Transformers.js runs on the CPU (WebAssembly). */
export async function gpuSupport(): Promise<GpuSupport> {
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter: () => Promise<{ features: { has: (name: string) => boolean } } | null> } }).gpu;
  if (!gpu) return { webgpu: false, f16: false, reason: "This browser has no WebGPU. Use a recent Chrome or Edge, or Safari 26." };
  try {
    const adapter = await gpu.requestAdapter();
    if (!adapter) return { webgpu: false, f16: false, reason: "WebGPU is present but found no GPU adapter (it may be blocked or disabled)." };
    return { webgpu: true, f16: adapter.features.has("shader-f16"), reason: "" };
  } catch (error) {
    return { webgpu: false, f16: false, reason: error instanceof Error ? error.message : String(error) };
  }
}
