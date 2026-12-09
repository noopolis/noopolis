// The two in-browser engines behind one small interface: install (download into the browser cache with progress),
// check, remove, chat and embed. Each engine's library loads on first use, inside the models worker only.
import type { InitProgressReport } from "@mlc-ai/web-llm";
import type { InstallProgress, LocalModel } from "../src/workbench/shared/index.ts";
import { decisionBudget, decisionSchema, guidedDecision, readDecision, REPLY, type Decision, type DecisionTool } from "./chat-decision.ts";
import { guidedGenerator, type GuidedPipe, type TextMessage } from "./transformers-guided.ts";

export type Progress = (progress: InstallProgress) => void;
export type { TextMessage };

interface Loaded {
  chat: (messages: TextMessage[], maxTokens: number) => Promise<string>;
  /** `maxTokens` bounds each free field of the decision. */
  decide: (messages: TextMessage[], tools: DecisionTool[], maxTokens: number) => Promise<Decision>;
  embed: (texts: string[]) => Promise<number[][]>;
  dispose: () => Promise<void>;
}

// Free lines (narration, room talk, closing lines) are sampled, so people in one room do not all say the same thing.
// Decisions stay greedy and constrained.
const SAMPLED = { do_sample: true, temperature: 0.7, top_k: 40, repetition_penalty: 1.2 };

type Device = "webgpu" | "wasm";
let device: Promise<Device> | undefined;
/** WebGPU when the worker has an adapter, else WebAssembly on the CPU. */
const pickDevice = (): Promise<Device> => {
  device ??= (async () => {
    const gpu = (navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown> } }).gpu;
    return gpu && await gpu.requestAdapter().catch(() => null) ? "webgpu" : "wasm";
  })();
  return device;
};

const task = (model: LocalModel): "text-generation" | "feature-extraction" => (model.kind === "embedding" ? "feature-extraction" : "text-generation");

async function transformers() {
  const lib = await import("@huggingface/transformers");
  lib.env.allowLocalModels = false;
  return lib;
}

type Pipe = ((input: unknown, options?: object) => Promise<unknown>) & GuidedPipe & { dispose: () => Promise<void> };

async function loadTransformers(model: LocalModel, progress?: Progress): Promise<Loaded> {
  const lib = await transformers();
  const where = await pickDevice();
  const files = new Map<string, { loaded: number; total: number }>();
  const pipe = await lib.pipeline(task(model), model.model, {
    device: where,
    ...(model.dtype && { dtype: model.dtype as "q4" }),
    progress_callback: (info: { status: string; file?: string; loaded?: number; total?: number }) => {
      if (!progress || info.status !== "progress" || !info.file) return;
      files.set(info.file, { loaded: info.loaded ?? 0, total: info.total ?? 0 });
      const all = [...files.values()];
      progress({ loaded: all.reduce((sum, file) => sum + file.loaded, 0), total: all.reduce((sum, file) => sum + file.total, 0), text: info.file });
    },
  }) as unknown as Pipe;
  return {
    async chat(messages, maxTokens) {
      const out = await pipe(messages, { max_new_tokens: maxTokens, ...SAMPLED }) as { generated_text: string | { role: string; content: string }[] }[];
      const text = out[0]?.generated_text;
      return Array.isArray(text) ? text[text.length - 1]?.content ?? "" : text ?? "";
    },
    decide: (messages, tools, maxTokens) => guidedDecision(guidedGenerator(pipe, messages), tools, maxTokens),
    async embed(texts) {
      const tensor = await pipe(texts, { pooling: "mean", normalize: true }) as { tolist: () => number[][] };
      return tensor.tolist();
    },
    dispose: () => pipe.dispose(),
  };
}

async function loadWebllm(model: LocalModel, progress?: Progress): Promise<Loaded> {
  const lib = await import("@mlc-ai/web-llm");
  const engine = await lib.CreateMLCEngine(model.model, {
    initProgressCallback: (report: InitProgressReport) => progress?.({ loaded: report.progress, total: 1, text: report.text }),
  });
  return {
    async chat(messages, maxTokens) {
      const reply = await engine.chat.completions.create({ messages, max_tokens: maxTokens, temperature: SAMPLED.temperature, frequency_penalty: 0.5, presence_penalty: 0.5 });
      return reply.choices[0]?.message.content ?? "";
    },
    // WebLLM holds the reply to the decision's JSON schema (XGrammar); text that still fails to parse is the reply.
    async decide(messages, tools, maxTokens) {
      const reply = await engine.chat.completions.create({
        messages, max_tokens: decisionBudget(tools, maxTokens), temperature: 0, response_format: { type: "json_object", schema: JSON.stringify(decisionSchema(tools)) },
      });
      const text = reply.choices[0]?.message.content ?? "";
      return readDecision(text, tools) ?? { name: REPLY.name, arguments: { text } };
    },
    async embed(texts) {
      const reply = await engine.embeddings.create({ input: texts });
      return reply.data.map((row: { embedding: number[] }) => row.embedding);
    },
    dispose: () => engine.unload(),
  };
}

const loaded = new Map<string, Promise<Loaded>>();
const keyOf = (model: LocalModel): string => [model.engine, model.model, model.dtype ?? ""].join("|");

/** The loaded model, loading (and downloading, if needed) on first use. One model per engine stays loaded. */
export function useModel(model: LocalModel, progress?: Progress): Promise<Loaded> {
  const key = keyOf(model);
  let ready = loaded.get(key);
  if (!ready) {
    for (const [other, old] of loaded) {
      if (other.startsWith(model.engine + "|")) { loaded.delete(other); void old.then((done) => done.dispose(), () => undefined); }
    }
    ready = model.engine === "webllm" ? loadWebllm(model, progress) : loadTransformers(model, progress);
    ready.catch(() => loaded.delete(key));
    loaded.set(key, ready);
  }
  return ready;
}

export async function installModel(model: LocalModel, progress: Progress): Promise<{ device: Device }> {
  await useModel(model, progress);
  return { device: model.engine === "webllm" ? "webgpu" : await pickDevice() };
}

export async function isCached(model: LocalModel): Promise<boolean> {
  if (model.engine === "webllm") return (await import("@mlc-ai/web-llm")).hasModelInCache(model.model);
  const lib = await transformers();
  return lib.ModelRegistry.is_pipeline_cached(task(model), model.model, model.dtype ? { dtype: model.dtype as "q4" } : {});
}

export async function removeModel(model: LocalModel): Promise<void> {
  const key = keyOf(model);
  const old = loaded.get(key);
  loaded.delete(key);
  if (old) await old.then((done) => done.dispose(), () => undefined);
  if (model.engine === "webllm") { await (await import("@mlc-ai/web-llm")).deleteModelAllInfoInCache(model.model); return; }
  const lib = await transformers();
  await lib.ModelRegistry.clear_pipeline_cache(task(model), model.model, model.dtype ? { dtype: model.dtype as "q4" } : {});
}
