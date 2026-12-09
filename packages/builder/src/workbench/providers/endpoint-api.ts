// OpenAI-compatible endpoints (Ollama, LM Studio, llama.cpp server, vLLM, any other): list their models from
// /models and explain the usual reason a browser cannot reach a local server, which is CORS.
import type { ModelKind } from "../shared/index.ts";

export interface EndpointPreset { id: string; label: string; baseUrl: string; cors: string }

export const PRESETS: readonly EndpointPreset[] = [
  { id: "ollama", label: "Ollama", baseUrl: "http://localhost:11434/v1", cors: "Start Ollama with this page allowed: OLLAMA_ORIGINS=\"{origin}\" ollama serve" },
  { id: "lmstudio", label: "LM Studio", baseUrl: "http://localhost:1234/v1", cors: "In LM Studio, open the Developer tab and turn on \"Enable CORS\"." },
  { id: "llamacpp", label: "llama.cpp", baseUrl: "http://localhost:8080/v1", cors: "Run llama-server with --host 127.0.0.1; it answers browsers by default." },
  { id: "vllm", label: "vLLM", baseUrl: "http://localhost:8000/v1", cors: "Start vLLM with --allowed-origins '[\"{origin}\"]'." },
];

export type Discovery = { ok: true; models: { id: string; kind: ModelKind }[] } | { ok: false; reason: string; cors: boolean };

/** Embedding models by their usual names; everything else is offered as chat. */
export const guessKind = (id: string): ModelKind => (/embed|bge-|e5-|gte-|minilm|nomic-embed|arctic-embed/i.test(id) ? "embedding" : "chat");

export const normalizeBase = (url: string): string => url.trim().replace(/\/+$/, "").replace(/\/(models|chat\/completions)$/, "");

/** GET <base>/models. A network error from a page is almost always CORS (or the server is not running). */
export async function discoverModels(baseUrl: string, key: string, send: typeof fetch = fetch): Promise<Discovery> {
  let url: URL;
  try {
    url = new URL(normalizeBase(baseUrl) + "/models");
  } catch {
    return { ok: false, reason: "That is not a URL. Try http://localhost:11434/v1.", cors: false };
  }
  try {
    const response = await send(url, key ? { headers: { authorization: "Bearer " + key } } : {});
    if (!response.ok) return { ok: false, reason: "The endpoint answered " + response.status + (response.status === 401 ? ": it needs a key." : "."), cors: false };
    const body = await response.json() as { data?: { id?: string }[]; models?: { name?: string; model?: string }[] };
    const ids = body.data?.flatMap((row) => (row.id ? [row.id] : [])) ?? body.models?.flatMap((row) => (row.model ?? row.name ? [row.model ?? row.name ?? ""] : [])) ?? [];
    return { ok: true, models: [...new Set(ids)].sort().map((id) => ({ id, kind: guessKind(id) })) };
  } catch {
    return { ok: false, reason: "This page could not reach " + url.origin + ". Either nothing is running there, or the server blocks other origins (CORS).", cors: true };
  }
}

/** The CORS fix for a preset, written for this page's origin. */
export function corsHint(preset: EndpointPreset | undefined, origin: string): string {
  const page = !origin || origin === "null" || origin.startsWith("file:") ? "*" : origin;
  return (preset?.cors ?? "Allow this page's origin ({origin}) in the server's CORS settings.").split("{origin}").join(page);
}
