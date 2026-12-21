// OpenAI-compatible endpoints (Ollama, LM Studio, llama.cpp server, vLLM, any other): list their models from
// /models and explain the usual reason a browser cannot reach a local server, which is CORS.
import type { ModelKind } from "../shared/index.ts";

export interface EndpointPreset { id: string; label: string; baseUrl: string; cors: string }

export const PRESETS: readonly EndpointPreset[] = [
  { id: "ollama", label: "Ollama", baseUrl: "http://localhost:11434/v1", cors: "Start Ollama with this page allowed: OLLAMA_ORIGINS=\"{origin}\" ollama serve" },
  { id: "lmstudio", label: "LM Studio", baseUrl: "http://localhost:1234/v1", cors: "In LM Studio, open the Developer tab and turn on \"Enable CORS\"." },
  { id: "llamacpp", label: "llama.cpp", baseUrl: "http://localhost:8080/v1", cors: "Run llama-server with --host 127.0.0.1; it answers browsers by default." },
  { id: "openrouter", label: "OpenRouter gateway", baseUrl: "https://openrouter.ai/api/v1", cors: "Check that the gateway accepts this page's origin ({origin})." },
  { id: "vllm", label: "vLLM", baseUrl: "http://localhost:8000/v1", cors: "Start vLLM with --allowed-origins '[\"{origin}\"]'." },
];

export type Discovery = { ok: true; models: { id: string; kind: ModelKind }[] } | { ok: false; reason: string; cors: boolean; trustOrigin?: string };

/** Embedding models by their usual names; everything else is offered as chat. */
export const guessKind = (id: string): ModelKind => (/embed|bge-|e5-|gte-|minilm|nomic-embed|arctic-embed/i.test(id) ? "embedding" : "chat");

export const normalizeBase = (url: string): string => url.trim().replace(/\/+$/, "").replace(/\/(models|chat\/completions)$/, "");

/** Fetch hides certificate and CORS details. Offer the HTTPS origin only when the connection failed. */
function connectionFailure(url: URL, error: unknown): Extract<Discovery, { ok: false }> {
  if (!(error instanceof TypeError)) return { ok: false, cors: false, reason: "The endpoint did not reply in time. Check the server and retry." };
  return { ok: false, cors: true, reason: "This page could not reach " + url.origin + ". Check the server and its browser access settings.",
    ...(url.protocol === "https:" && { trustOrigin: url.origin }) };
}

export async function discoverModels(baseUrl: string, key: string, send: typeof fetch = fetch): Promise<Discovery> {
  let url: URL;
  try {
    url = new URL(normalizeBase(baseUrl) + "/models");
  } catch {
    return { ok: false, reason: "That is not a URL. Try http://localhost:11434/v1.", cors: false };
  }
  let response: Response;
  try {
    response = await send(url, { signal: AbortSignal.timeout(15000), headers: key ? { authorization: "Bearer " + key } : {} });
  } catch (error) { return connectionFailure(url, error); }
  try {
    if (!response.ok) return { ok: false, reason: "The endpoint answered " + response.status + (response.status === 401 ? ": it needs a key." : "."), cors: false };
    const body = await response.json() as { data?: { id?: string }[]; models?: { name?: string; model?: string }[] };
    const ids = body.data?.flatMap((row) => (row.id ? [row.id] : [])) ?? body.models?.flatMap((row) => (row.model ?? row.name ? [row.model ?? row.name ?? ""] : [])) ?? [];
    return { ok: true, models: [...new Set(ids)].sort().map((id) => ({ id, kind: guessKind(id) })) };
  } catch {
    return { ok: false, reason: "The endpoint returned an unreadable model list.", cors: false };
  }
}

/** The CORS fix for a preset, written for this page's origin. */
export function corsHint(preset: EndpointPreset | undefined, origin: string): string {
  const page = !origin || origin === "null" || origin.startsWith("file:") ? "*" : origin;
  return (preset?.cors ?? "Allow this page's origin ({origin}) in the server's CORS settings.").split("{origin}").join(page);
}

export type ChatTest = { ok: boolean; message: string; trustOrigin?: string };

/** Send a single short turn. Server error bodies can contain credentials. */
export async function testChat(baseUrl: string, key: string, model: string, send: typeof fetch = fetch): Promise<ChatTest> {
  const base = normalizeBase(baseUrl);
  let picked = model.trim();
  if (!picked) {
    const found = await discoverModels(base, key, send);
    if (!found.ok) return { ok: false, message: found.reason, ...(found.trustOrigin && { trustOrigin: found.trustOrigin }) };
    picked = found.models.find((m) => m.kind === "chat")?.id ?? "";
    if (!picked) return { ok: false, message: "No chat model is available. Enter a chat model ID to test." };
  }
  let url: URL;
  try { url = new URL(base + "/chat/completions"); }
  catch { return { ok: false, message: "Enter a valid endpoint URL." }; }
  let response: Response;
  try {
    response = await send(url, {
      method: "POST", signal: AbortSignal.timeout(60000),
      headers: { "content-type": "application/json", ...(key && { authorization: "Bearer " + key }) },
      body: JSON.stringify({ model: picked, messages: [{ role: "user", content: "Reply with Hello." }], max_tokens: 32, stream: false }),
    });
  } catch (error) {
    const failure = connectionFailure(url, error);
    return { ok: false, message: failure.reason, ...(failure.trustOrigin && { trustOrigin: failure.trustOrigin }) };
  }
  try {
    if (!response.ok) return { ok: false, message: response.status === 401 || response.status === 403
      ? "The endpoint refused the key. Check your API key." : "The endpoint returned HTTP " + response.status + ". Check the URL and model." };
    const body = await response.json() as { choices?: { message?: { content?: string } }[] };
    const content = body?.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) return { ok: false, message: "The endpoint returned no reply text." };
    return { ok: true, message: picked + " replied: " + (key ? content.replaceAll(key, "[hidden]") : content).trim() };
  } catch {
    return { ok: false, message: "Could not read a reply. Check the URL, server and browser access settings, then retry." };
  }
}
