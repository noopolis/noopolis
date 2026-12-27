// The two in-browser engines behind one small interface: install (download into the browser cache with progress),
// check, remove, chat and embed. Each engine's library loads on first use, inside the models worker only.
import type { InitProgressReport, ModelRecord } from "@mlc-ai/web-llm";
import type { InstallProgress, LocalModel } from "../src/workbench/shared/index.ts";
import { decisionBudget, decisionSchema, guidedDecision, readDecision, REPLY, type Decision, type DecisionTool } from "./chat-decision.ts";
import { stripThinking } from "./society-talk-line.ts";
import { guidedGenerator, type GuidedPipe, type TextMessage } from "./transformers-guided.ts";

export type Progress = (progress: InstallProgress) => void;
export type { TextMessage };

/** A chat reply and, when the engine reports them, its tokens. */
export interface Said { text: string; tokens?: { input: number; output: number; total: number } | undefined }

interface Loaded {
  chat: (messages: TextMessage[], maxTokens: number) => Promise<Said>;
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

/** An engine library that did not load (the offline file imports it from its pinned web address): every model on
 *  it is unavailable, which the worker's reply says (local-models-worker.ts). */
export class EngineUnavailable extends Error {
  constructor() { super("The browser model engine did not load."); }
}
// Offline, the offline file does not try.
async function engineLibrary<T>(load: () => Promise<T>): Promise<T> {
  if (globalThis.origin === "null" && !navigator.onLine) throw new EngineUnavailable();
  try { return await load(); } catch { throw new EngineUnavailable(); }
}
const webllm = () => engineLibrary(() => import("@mlc-ai/web-llm"));

async function transformers() {
  const lib = await engineLibrary(() => import("@huggingface/transformers"));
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
  const formatPrompt = (messages: TextMessage[]): string | null => {
    try {
      const rendered = pipe.tokenizer?.apply_chat_template?.(messages, { tokenize: false, add_generation_prompt: true, enable_thinking: false });
      return typeof rendered === "string" && rendered.length ? rendered : null;
    } catch { return null; }
  };
  return {
    async chat(messages, maxTokens) {
      const formatted = formatPrompt(messages);
      const out = await pipe(formatted ?? messages, { max_new_tokens: maxTokens, ...(formatted !== null && { return_full_text: false }), ...SAMPLED }) as { generated_text: string | { role: string; content: string }[] }[];
      const text = out[0]?.generated_text;
      const raw = Array.isArray(text) ? text[text.length - 1]?.content ?? "" : text ?? "";
      return { text: stripThinking(raw) };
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
  const lib = await webllm();
  const engine = await lib.CreateMLCEngine(model.model, {
    initProgressCallback: (report: InitProgressReport) => progress?.({ loaded: report.progress, total: 1, text: report.text }),
  });
  return {
    async chat(messages, maxTokens) {
      const reply = await engine.chat.completions.create({
        messages, max_tokens: maxTokens, temperature: SAMPLED.temperature, frequency_penalty: 0.5, presence_penalty: 0.5,
        extra_body: { enable_thinking: false },
      });
      const used = reply.usage;
      return { text: stripThinking(reply.choices[0]?.message.content ?? ""),
        ...(used && { tokens: { input: used.prompt_tokens, output: used.completion_tokens, total: used.total_tokens } }) };
    },
    // WebLLM holds the reply to the decision's JSON schema (XGrammar); text that still fails to parse is the reply.
    async decide(messages, tools, maxTokens) {
      const reply = await engine.chat.completions.create({
        messages, max_tokens: decisionBudget(tools, maxTokens), temperature: 0,
        response_format: { type: "json_object", schema: JSON.stringify(decisionSchema(tools)) },
        extra_body: { enable_thinking: false },
      });
      const text = stripThinking(reply.choices[0]?.message.content ?? "");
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

/**
 * Downloads a WebLLM model's files into the caches WebLLM reads them from (the Cache API, under its own scopes and
 * keys, as its loader writes them) without touching the GPU, so a later load only sets the model up. Transformers.js
 * models download as they load.
 */
export async function fetchModel(model: LocalModel, progress?: Progress): Promise<void> {
  if (model.engine !== "webllm") return;
  const lib = await webllm();
  const record = lib.prebuiltAppConfig.model_list.find((r: ModelRecord) => r.model_id === model.model);
  if (!record) throw Error("WebLLM has no model " + model.model + ".");
  // WebLLM's own model URL rule (cleanModelUrl): the repository's main branch.
  let base = record.model.endsWith("/") ? record.model : record.model + "/";
  if (!/.+\/resolve\/.+\//.test(base)) base += "resolve/main/";
  const put = async (scope: string, url: string): Promise<Response> => {
    const cache = await caches.open(scope);
    if (!await cache.match(url)) await cache.add(url);
    const kept = await cache.match(url);
    if (!kept) throw Error("Could not keep " + url + ".");
    return kept;
  };
  const config = await (await put("webllm/config", new URL("mlc-chat-config.json", base).href)).json() as { tokenizer_files?: string[] };
  for (const file of config.tokenizer_files ?? []) await put("webllm/model", new URL(file, base).href);
  await put("webllm/wasm", record.model_lib);
  const shards = (await (await put("webllm/model", new URL("tensor-cache.json", base).href)).json() as { records: { dataPath: string; nbytes: number }[] }).records;
  const total = shards.reduce((sum, shard) => sum + shard.nbytes, 0), queue = [...shards];
  let loaded = 0;
  // Four at a time, as WebLLM downloads them.
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let shard = queue.shift(); shard; shard = queue.shift()) {
      await put("webllm/model", new URL(shard.dataPath, base).href);
      loaded += shard.nbytes;
      progress?.({ loaded, total, text: shard.dataPath });
    }
  }));
}

export async function installModel(model: LocalModel, progress: Progress): Promise<{ device: Device }> {
  await useModel(model, progress);
  return { device: model.engine === "webllm" ? "webgpu" : await pickDevice() };
}

export async function isCached(model: LocalModel): Promise<boolean> {
  if (model.engine === "webllm") return (await webllm()).hasModelInCache(model.model);
  const lib = await transformers();
  return lib.ModelRegistry.is_pipeline_cached(task(model), model.model, model.dtype ? { dtype: model.dtype as "q4" } : {});
}

export async function removeModel(model: LocalModel): Promise<void> {
  const key = keyOf(model);
  const old = loaded.get(key);
  loaded.delete(key);
  if (old) await old.then((done) => done.dispose(), () => undefined);
  if (model.engine === "webllm") { await (await webllm()).deleteModelAllInfoInCache(model.model); return; }
  const lib = await transformers();
  await lib.ModelRegistry.clear_pipeline_cache(task(model), model.model, model.dtype ? { dtype: model.dtype as "q4" } : {});
}
