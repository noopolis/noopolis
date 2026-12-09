// Hosted model providers: the chat models Daimon's browser catalog knows for each (hosted-models.json), a few
// embedding models, and the one cheap request that proves a key works. Keys go only to the provider's own API.
import type { ModelKind } from "../shared/index.ts";
import catalog from "./hosted-models.json" with { type: "json" };

export interface HostedProvider {
  id: string;
  label: string;
  /** The request that lists models (or reads the key) and so proves the key works. */
  test: (key: string) => { url: string; headers: Record<string, string> };
  embeddings: string[];
}

const bearer = (url: string) => (key: string) => ({ url, headers: { authorization: "Bearer " + key } });

export const HOSTED: readonly HostedProvider[] = [
  {
    id: "anthropic", label: "Anthropic", embeddings: [],
    test: (key) => ({ url: "https://api.anthropic.com/v1/models", headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" } }),
  },
  { id: "openai", label: "OpenAI", embeddings: ["text-embedding-3-small", "text-embedding-3-large"], test: bearer("https://api.openai.com/v1/models") },
  {
    id: "google", label: "Google", embeddings: ["gemini-embedding-001", "text-embedding-004"],
    test: (key) => ({ url: "https://generativelanguage.googleapis.com/v1beta/models", headers: { "x-goog-api-key": key } }),
  },
  { id: "openrouter", label: "OpenRouter", embeddings: ["openai/text-embedding-3-small"], test: bearer("https://openrouter.ai/api/v1/key") },
  { id: "groq", label: "Groq", embeddings: [], test: bearer("https://api.groq.com/openai/v1/models") },
  { id: "mistral", label: "Mistral", embeddings: ["mistral-embed"], test: bearer("https://api.mistral.ai/v1/models") },
  { id: "deepseek", label: "DeepSeek", embeddings: [], test: bearer("https://api.deepseek.com/models") },
  { id: "xai", label: "xAI", embeddings: [], test: bearer("https://api.x.ai/v1/models") },
  { id: "together", label: "Together", embeddings: ["BAAI/bge-large-en-v1.5"], test: bearer("https://api.together.xyz/v1/models") },
  { id: "cerebras", label: "Cerebras", embeddings: [], test: bearer("https://api.cerebras.ai/v1/models") },
  { id: "fireworks", label: "Fireworks", embeddings: ["nomic-ai/nomic-embed-text-v1.5"], test: bearer("https://api.fireworks.ai/inference/v1/models") },
];

/** A hosted provider's models of one kind: chat from Daimon's catalog, embeddings from the list above. */
export function hostedModels(provider: HostedProvider, kind: ModelKind): string[] {
  return kind === "embedding" ? provider.embeddings : catalog.filter((row) => row.provider === provider.id).map((row) => row.id);
}

export type TestResult = { ok: true } | { ok: false; reason: string };

/** Sends the provider's test request. The key is never part of the result. */
export async function testKey(provider: HostedProvider, key: string, send: typeof fetch = fetch): Promise<TestResult> {
  const { url, headers } = provider.test(key);
  try {
    const response = await send(url, { headers });
    if (response.ok) return { ok: true };
    return { ok: false, reason: response.status === 401 || response.status === 403 ? "The provider refused this key (" + response.status + ")." : "The provider answered " + response.status + "." };
  } catch {
    return { ok: false, reason: "Could not reach " + new URL(url).host + ". Check the network, or the provider may not allow browser calls." };
  }
}
