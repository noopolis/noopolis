// The city tour's storyteller: one short chat call on the first chat model set up in Settings > Providers, the model
// narrator voices speak on. Endpoints and OpenAI-compatible hosted providers get one plain chat completion, Anthropic
// one message, browser models one chat turn in the models worker. Any failure, and no model at all, answers null, so the
// tour keeps its authored narration. Keys go only to the provider's own API and never into a reply or an error.
import { chatLocal } from "./local-models.ts";
import { agentRunModel, readProviders, type ProvidersState } from "./model-providers.ts";

/** The system prompt, the chat turns (user first, alternating, ending on the user) and the reply's token cap. */
export interface TourAsk { system: string; turns: readonly string[]; maxTokens: number }

// The OpenAI-compatible chat base of each hosted provider that has one.
const HOSTED_CHAT: Readonly<Record<string, string>> = {
  openai: "https://api.openai.com/v1", openrouter: "https://openrouter.ai/api/v1", groq: "https://api.groq.com/openai/v1",
  mistral: "https://api.mistral.ai/v1", deepseek: "https://api.deepseek.com", xai: "https://api.x.ai/v1", together: "https://api.together.xyz/v1",
  cerebras: "https://api.cerebras.ai/v1", fireworks: "https://api.fireworks.ai/inference/v1", google: "https://generativelanguage.googleapis.com/v1beta/openai",
};
// A storyteller that has not answered by then is not waited for any more.
const WAIT_MS = 20000;

async function completion(url: string, headers: Record<string, string>, body: object, signal: AbortSignal, send: typeof fetch): Promise<unknown> {
  const response = await send(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body), signal });
  return response.ok ? response.json() : null;
}

/** Tells one ask on the configured chat model; null when there is none, or it fails or says nothing. */
export async function tellTour(ask: TourAsk, signal: AbortSignal, state: ProvidersState = readProviders(), send: typeof fetch = fetch,
  local: typeof chatLocal = chatLocal): Promise<string | null> {
  const run = agentRunModel(undefined, "", state);
  if (!run || run.source === "test") return null;
  const messages = [{ role: "system" as const, content: ask.system },
    ...ask.turns.map((content, i) => ({ role: i % 2 ? "assistant" as const : "user" as const, content }))];
  const within = AbortSignal.any([signal, AbortSignal.timeout(WAIT_MS)]);
  try {
    let reply: unknown;
    if (run.source === "browser") reply = await local({ engine: run.engine, model: run.model, kind: "chat", dtype: run.dtype }, messages, ask.maxTokens);
    else if (run.source === "hosted" && run.provider === "anthropic") {
      const body = await completion("https://api.anthropic.com/v1/messages", { "x-api-key": run.key, "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true" }, { model: run.model, system: ask.system, messages: messages.slice(1), max_tokens: ask.maxTokens }, within, send);
      reply = (body as { content?: { text?: unknown }[] } | null)?.content?.[0]?.text;
    } else {
      const base = run.source === "endpoint" ? run.baseUrl.replace(/\/+$/, "") : HOSTED_CHAT[run.provider];
      if (!base) return null;
      // OpenAI's own reasoning models take only max_completion_tokens.
      const cap = run.provider === "openai" ? { max_completion_tokens: ask.maxTokens } : { max_tokens: ask.maxTokens, temperature: 0.5 };
      const body = await completion(base + "/chat/completions", run.key ? { authorization: "Bearer " + run.key } : {},
        { model: run.model, messages, stream: false, ...cap }, within, send);
      reply = (body as { choices?: { message?: { content?: unknown } }[] } | null)?.choices?.[0]?.message?.content;
    }
    return typeof reply === "string" && reply.trim() ? reply : null;
  } catch {
    return null;
  }
}
