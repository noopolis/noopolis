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

/** One tour model call (the storyteller's, or a family message's in the film) as the events console reads it: the
 *  same fields a mind run's `model` entry carries. */
export interface TourCall {
  at: string; purpose: "tour" | "family"; source: string; provider: string; model: string; ms: number; stop: string; error?: string;
  system: string; messages: { role: string; content: string }[]; reply: string; tokens?: { input: number; output: number; total: number };
}
// The tour's model calls, the only record of them: the last few hundred, numbered from the first.
const CALLS_KEPT = 200;
const calls: TourCall[] = [];
let callCount = 0;

/** Keeps one tour model call for the events console. */
export function recordTourCall(call: TourCall): void {
  calls.push(call);
  callCount += 1;
  if (calls.length > CALLS_KEPT) calls.shift();
}

/** The tour model calls numbered `since` and later that are still kept, and the number the next call takes. */
export function tourCalls(since: number): { next: number; calls: { n: number; call: TourCall }[] } {
  const first = callCount - calls.length;
  return { next: callCount, calls: calls.slice(Math.max(0, since - first)).map((call, index) => ({ n: Math.max(since, first) + index, call })) };
}

interface Usage { prompt_tokens?: number; completion_tokens?: number; input_tokens?: number; output_tokens?: number }
const tokensOf = (body: unknown): TourCall["tokens"] => {
  const usage = (body as { usage?: Usage } | null)?.usage;
  const input = usage?.prompt_tokens ?? usage?.input_tokens ?? 0, output = usage?.completion_tokens ?? usage?.output_tokens ?? 0;
  return input + output > 0 ? { input, output, total: input + output } : undefined;
};

/** Tells one ask on the configured chat model; null when there is none, or it fails or says nothing. */
export async function tellTour(ask: TourAsk, signal: AbortSignal, state: ProvidersState = readProviders(), send: typeof fetch = fetch,
  local: typeof chatLocal = chatLocal): Promise<string | null> {
  const run = agentRunModel(undefined, "", state);
  if (!run || run.source === "test") return null;
  const messages = [{ role: "system" as const, content: ask.system },
    ...ask.turns.map((content, i) => ({ role: i % 2 ? "assistant" as const : "user" as const, content }))];
  const within = AbortSignal.any([signal, AbortSignal.timeout(WAIT_MS)]);
  const started = performance.now(), at = new Date().toISOString();
  let reply: unknown, body: unknown, error = "";
  try {
    if (run.source === "browser") reply = await local({ engine: run.engine, model: run.model, kind: "chat", dtype: run.dtype }, messages, ask.maxTokens);
    else if (run.source === "hosted" && run.provider === "anthropic") {
      body = await completion("https://api.anthropic.com/v1/messages", { "x-api-key": run.key, "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true" }, { model: run.model, system: ask.system, messages: messages.slice(1), max_tokens: ask.maxTokens }, within, send);
      reply = (body as { content?: { text?: unknown }[] } | null)?.content?.[0]?.text;
    } else {
      const base = run.source === "endpoint" ? run.baseUrl.replace(/\/+$/, "") : HOSTED_CHAT[run.provider];
      if (!base) return null;
      // OpenAI's own reasoning models take only max_completion_tokens.
      const cap = run.provider === "openai" ? { max_completion_tokens: ask.maxTokens } : { max_tokens: ask.maxTokens, temperature: 0.5 };
      body = await completion(base + "/chat/completions", run.key ? { authorization: "Bearer " + run.key } : {},
        { model: run.model, messages, stream: false, ...cap }, within, send);
      reply = (body as { choices?: { message?: { content?: unknown } }[] } | null)?.choices?.[0]?.message?.content;
    }
  } catch (failed) {
    error = failed instanceof Error ? failed.message : String(failed);
  }
  const text = typeof reply === "string" && reply.trim() ? reply : null, tokens = tokensOf(body);
  if (!error && body === null) error = "The provider answered with an error.";
  recordTourCall({ at, purpose: "tour", source: run.source, provider: run.provider, model: run.model, ms: Math.round(performance.now() - started),
    stop: error ? "error" : "stop", ...(error && { error }), system: ask.system, messages: messages.slice(1), reply: text ?? "", ...(tokens && { tokens }) });
  return text;
}
