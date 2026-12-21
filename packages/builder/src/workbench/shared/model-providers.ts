// The models this browser offers its agents, set in Settings > Providers: hosted providers with a key,
// OpenAI-compatible endpoints (Ollama, LM Studio, llama.cpp, vLLM) and models installed in the browser
// (Transformers.js or WebLLM). Everything here, keys and endpoints included, stays in this browser's storage:
// nothing reads it into a project, an export or a log. An agent keeps only its chosen model id.
import { ENDPOINT_PROVIDERS } from "@noopolis/model";

export type ModelKind = "chat" | "embedding";
export type ProviderType = "hosted" | "endpoint" | "browser" | "test";
export type BrowserEngine = "transformers" | "webllm";

export interface ProviderModel { id: string; kind: ModelKind; dtype?: string | undefined; bytes?: number | undefined }
export interface ProviderEntry {
  id: string;
  type: ProviderType;
  label: string;
  baseUrl?: string | undefined;
  key?: string | undefined;
  models: ProviderModel[];
}
export interface ProvidersState { providers: ProviderEntry[]; memorySearch: string }

/** A configured model as a picker lists it. `ref` is "<provider>/<model id>". */
export interface ConfiguredModel { ref: string; provider: ProviderEntry; model: ProviderModel; label: string }

/** What a mind run needs to reach one model. Keys travel only to the mind worker. */
export type RunModel =
  | { source: "test"; ref: string; provider: string; model: string }
  | { source: "hosted"; ref: string; provider: string; model: string; key: string }
  | { source: "endpoint"; ref: string; provider: string; model: string; baseUrl: string; key: string }
  | { source: "browser"; ref: string; provider: string; model: string; engine: BrowserEngine; dtype?: string | undefined };

export const BROWSER_PROVIDERS: Readonly<Record<BrowserEngine, { id: string; label: string }>> = {
  transformers: { id: "transformers-js", label: "Transformers.js" },
  webllm: { id: "webllm", label: "WebLLM" },
};

/** The small chat model offered when nothing is configured: Transformers.js, 4-bit, under 1 GB. */
export const RECOMMENDED_MODEL = {
  engine: "transformers" as const,
  id: "onnx-community/Qwen2.5-0.5B-Instruct",
  label: "Qwen2.5 0.5B Instruct",
  // 4-bit weights with 32-bit math on the GPU: the q4f16 build replied with garbage on an Apple GPU.
  dtype: { webgpu: "q4", wasm: "q8" },
  bytes: { webgpu: 786_000_000, wasm: 512_000_000 },
};

const STORE = "noopolis-providers";
const EVENT = "noopolis-providers";
const empty = (): ProvidersState => ({ providers: [], memorySearch: "" });

// An endpoint's id becomes the Spawnfile provider of every agent that picks one of its models, so it never takes
// a name a hosted or browser provider uses, nor one Spawnfile keeps for a declared endpoint ("local", "custom").
const RESERVED = new Set(["anthropic", "openai", "google", "openrouter", "groq", "mistral", "deepseek", "xai", "together", "cerebras", "fireworks", "transformers-js", "webllm", "faux", ...ENDPOINT_PROVIDERS]);
const slug = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "endpoint";
const unreserved = (id: string): string => RESERVED.has(id) ? "custom-" + id : id;

/** A free provider id for a new endpoint named `name`. */
export function endpointProviderId(name: string, taken: readonly string[]): string {
  const base = unreserved(slug(name));
  let id = base;
  for (let n = 2; taken.includes(id); n += 1) id = base + "-" + n;
  return id;
}

// Endpoints saved before "local" and "custom" were kept back read under their free id.
const readEndpoint = (entry: ProviderEntry): ProviderEntry => entry.type === "endpoint" && ENDPOINT_PROVIDERS.has(entry.id) ? { ...entry, id: unreserved(entry.id) } : entry;

const isModel = (raw: unknown): raw is ProviderModel =>
  !!raw && typeof raw === "object" && typeof (raw as ProviderModel).id === "string" && ((raw as ProviderModel).kind === "chat" || (raw as ProviderModel).kind === "embedding");
const isProvider = (raw: unknown): raw is ProviderEntry => {
  if (!raw || typeof raw !== "object") return false;
  const entry = raw as ProviderEntry;
  return typeof entry.id === "string" && typeof entry.label === "string" && ["hosted", "endpoint", "browser", "test"].includes(entry.type) && Array.isArray(entry.models);
};

/** Reads the providers from this browser. A broken or missing store reads as nothing configured. */
export function readProviders(): ProvidersState {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(STORE) ?? "null");
    if (!raw || typeof raw !== "object") return empty();
    const state = raw as Partial<ProvidersState>;
    const providers = Array.isArray(state.providers) ? state.providers.filter(isProvider).map((p) => readEndpoint({ ...p, models: p.models.filter(isModel) })) : [];
    return { providers, memorySearch: typeof state.memorySearch === "string" ? state.memorySearch : "" };
  } catch {
    return empty();
  }
}

export function saveProviders(next: ProvidersState): void {
  try {
    localStorage.setItem(STORE, JSON.stringify(next));
  } catch {
    // Storage refused (private window): the change lasts for this page only.
  }
  window.dispatchEvent(new CustomEvent(EVENT));
}

/** Changes one provider (created from `base` when missing); a provider left with no models, key or endpoint goes. */
export function updateProvider(base: Omit<ProviderEntry, "models">, change: (entry: ProviderEntry) => ProviderEntry): ProvidersState {
  const state = readProviders();
  const old = state.providers.find((entry) => entry.id === base.id) ?? { ...base, models: [] };
  const next = change({ ...old, models: [...old.models] });
  const keep = next.models.length > 0 || !!next.key || !!next.baseUrl;
  const providers = state.providers.filter((entry) => entry.id !== base.id);
  const updated = { ...state, providers: keep ? [...providers, next] : providers };
  if (updated.memorySearch && !configuredIn(updated, "embedding").some((model) => model.ref === updated.memorySearch)) updated.memorySearch = "";
  saveProviders(updated);
  return updated;
}

export function setMemorySearch(ref: string): void {
  saveProviders({ ...readProviders(), memorySearch: ref });
}

export function onProvidersChange(listener: () => void): () => void {
  window.addEventListener(EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}

export const modelRef = (provider: string, model: string): string => provider + "/" + model;

/** Splits "<provider>/<model id>" at the first slash; model ids keep theirs. */
export function splitRef(ref: string): { provider: string; model: string } {
  const at = ref.indexOf("/");
  return at < 0 ? { provider: "", model: ref } : { provider: ref.slice(0, at), model: ref.slice(at + 1) };
}

const shortName = (id: string): string => id.split("/").pop() ?? id;

function configuredIn(state: ProvidersState, kind: ModelKind): ConfiguredModel[] {
  return state.providers.flatMap((provider) => provider.models.filter((model) => model.kind === kind).map((model) => ({
    ref: modelRef(provider.id, model.id), provider, model, label: shortName(model.id) + " · " + provider.label,
  })));
}

/** The chat or embedding models configured in this browser. Embedding models never reach a chat picker. */
export const configuredModels = (kind: ModelKind = "chat", state: ProvidersState = readProviders()): ConfiguredModel[] => configuredIn(state, kind);

export const engineOf = (providerId: string): BrowserEngine | undefined =>
  (Object.keys(BROWSER_PROVIDERS) as BrowserEngine[]).find((engine) => BROWSER_PROVIDERS[engine].id === providerId);

/** The run settings for a configured model, or null when it is not configured here. */
export function runModel(ref: string, state: ProvidersState = readProviders()): RunModel | null {
  const found = configuredIn(state, "chat").find((model) => model.ref === ref);
  if (!found) return null;
  const { provider, model } = found;
  const base = { ref, provider: provider.id, model: model.id };
  switch (provider.type) {
    case "test": return { source: "test", ...base };
    case "hosted": return provider.key ? { source: "hosted", ...base, key: provider.key } : null;
    case "endpoint": return provider.baseUrl ? { source: "endpoint", ...base, baseUrl: provider.baseUrl, key: provider.key ?? "" } : null;
    case "browser": {
      const engine = engineOf(provider.id);
      return engine ? { source: "browser", ...base, engine, dtype: model.dtype } : null;
    }
  }
}

/** The model an agent runs on: its own choice when configured here, else the run's default, else the first configured. */
export function agentRunModel(choice: string | undefined, fallback: string, state: ProvidersState = readProviders()): RunModel | null {
  return (choice ? runModel(choice, state) : null) ?? runModel(fallback, state) ?? runModel(configuredIn(state, "chat")[0]?.ref ?? "", state);
}

/** The source Settings > Providers opens at next, set by an offer elsewhere ("Connect an endpoint"); read once. */
let nextSource: "browser" | "endpoints" | "hosted" | undefined;
export const openProvidersAt = (source: "browser" | "endpoints" | "hosted"): void => { nextSource = source; };
export function takeProvidersSource(): "browser" | "endpoints" | "hosted" | undefined {
  const source = nextSource;
  nextSource = undefined;
  return source;
}
