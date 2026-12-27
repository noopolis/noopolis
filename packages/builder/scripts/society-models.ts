// Where a society session's model turns go. Hosted providers go through Daimon's own catalog and transports;
// OpenAI-compatible endpoints and browser models go through the chat adapter; the test model is the fake stream.
import { hash, type AgentMindSpec, type MindPlace } from "./society-bodies.ts";
import { boundedHistory, chatStream, currentWake, parseToolCalls, textOnly, toolRounds, TOOL_ROUNDS, type ChatReply, type Complete } from "./chat-adapter.ts";
import { decisionPrompt, decisionTools, REPLY, type Decision, type DecisionTargets } from "./chat-decision.ts";
import { fakeStream } from "./society-fake.ts";
import type { RunModel, SocietyModule, StreamFn } from "./society-payload.ts";

export interface ModelSource { model: unknown; key: string; stream: (spec: AgentMindSpec | null) => StreamFn | undefined }
export type LocalAsk = (request: object) => Promise<unknown>;

/** Asks the browser models worker through a port, one answer per request id. */
export function portAsk(port: MessagePort): LocalAsk {
  let asked = 0;
  const waiting = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
  port.onmessage = (event: MessageEvent<{ id: number; ok?: boolean; value?: unknown; error?: string; progress?: unknown }>) => {
    const reply = event.data;
    if (reply.progress) return;
    const pending = waiting.get(reply.id);
    waiting.delete(reply.id);
    if (reply.ok) pending?.resolve(reply.value);
    else pending?.reject(Error(reply.error ?? "The browser model failed."));
  };
  port.start();
  return (request) => {
    asked += 1;
    const id = asked;
    return new Promise((resolve, reject) => {
      waiting.set(id, { resolve, reject });
      port.postMessage({ ...request, id });
    });
  };
}

const headerRecord = (headers: Headers): Record<string, string> => {
  const record: Record<string, string> = {};
  headers.forEach((value, name) => { record[name] = value; });
  return record;
};

export interface EndpointOptions {
  /** Extra HTTP headers forwarded on every call (e.g. `X-Caller` for subproxy telemetry attribution). */
  headers?: Record<string, string> | undefined;
  /** When > 1, sends chunked bounded wake history (`boundedHistory`) instead of `currentWake` to preserve prefix caches. */
  historyWakes?: number | undefined;
}

interface EndpointUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  cached_tokens?: number;
  cache_read_input_tokens?: number;
  cache_creation_input_tokens?: number;
  cache_read_tokens?: number;
  cached_content_token_count?: number;
  input_tokens?: number;
  output_tokens?: number;
  prompt_tokens_details?: { cached_tokens?: number; cache_creation_tokens?: number };
}

/** Normalizes OpenAI, Anthropic, Gemini/AGY, and subproxy usage shapes into input/output/cacheRead/cacheWrite counts. */
export function parseEndpointUsage(raw: EndpointUsage | undefined): ChatReply["usage"] | undefined {
  if (!raw) return undefined;
  const cacheRead = raw.prompt_tokens_details?.cached_tokens
    ?? raw.cache_read_input_tokens
    ?? raw.cached_tokens
    ?? raw.cache_read_tokens
    ?? raw.cached_content_token_count
    ?? 0;
  const cacheWrite = raw.cache_creation_input_tokens ?? raw.prompt_tokens_details?.cache_creation_tokens ?? 0;
  const input = raw.prompt_tokens !== undefined ? raw.prompt_tokens : (raw.input_tokens ?? 0) + cacheRead + cacheWrite;
  const output = raw.completion_tokens ?? raw.output_tokens ?? 0;
  return { input, output, ...(cacheRead > 0 && { cacheRead }), ...(cacheWrite > 0 && { cacheWrite }) };
}

const supportsPromptCacheKey = (model: string): boolean => /^(?:gpt-|o[134](?:-|$)|codex)/i.test(model);

/** One OpenAI-compatible chat call, tools sent natively; a reply that writes <tool_call> blocks is read too. */
export function endpointComplete(baseUrl: string, key: string, model: string, send: typeof fetch = fetch, options?: EndpointOptions): Complete {
  let turn = 0;
  return async (request, signal, hooks) => {
    turn += 1;
    const tools = toolRounds(request.messages) < TOOL_ROUNDS ? request.tools : [];
    const messages = options?.historyWakes && options.historyWakes > 1
      ? boundedHistory(request.messages, options.historyWakes)
      : currentWake(request.messages);
    const sys = messages.find((m) => m.role === "system")?.content;
    const cacheKey = sys && supportsPromptCacheKey(model) ? "noopolis-" + hash(model + "\0" + sys).toString(16) : undefined;
    const payload: object = { model, messages, ...(tools.length && { tools }), ...(cacheKey && { prompt_cache_key: cacheKey }), stream: false };
    const response = await send(baseUrl.replace(/\/+$/, "") + "/chat/completions", {
      method: "POST",
      headers: { ...options?.headers, "content-type": "application/json", ...(key && { authorization: "Bearer " + key }) },
      body: JSON.stringify(hooks ? await hooks.payload(payload) : payload),
      ...(signal && { signal }),
    });
    await hooks?.response(response.status, headerRecord(response.headers));
    if (!response.ok) throw Error("The endpoint answered " + response.status + ": " + (await response.text()).slice(0, 200));
    const body = await response.json() as { usage?: EndpointUsage; choices?: { message?: { content?: string | null; tool_calls?: { id?: string; function?: { name?: string; arguments?: string } }[] } }[] };
    const parsedUsage = parseEndpointUsage(body.usage);
    const usage = parsedUsage && { usage: parsedUsage };
    const message = body.choices?.[0]?.message;
    const calls = (message?.tool_calls ?? []).flatMap((call, index) => {
      try {
        const args: unknown = JSON.parse(call.function?.arguments || "{}");
        return call.function?.name && args && typeof args === "object" ? [{ id: call.id || "call-" + turn + "-" + index, name: call.function.name, arguments: args as Record<string, unknown> }] : [];
      } catch { return []; }
    });
    const text = message?.content ?? "";
    if (calls.length) return { text, calls, ...usage };
    // On the closing turn no tool runs, but a model that still writes a call block must not speak it as its line.
    const parsed = parseToolCalls(text, request.tools.map((tool) => tool.function.name), turn);
    return { ...(tools.length ? parsed : { text: parsed.text, calls: [] }), ...usage };
  };
}

/** One turn on a browser model: while tools are offered it fills in one decision (an action and its fields), else it
 * writes its closing line. */
export function localComplete(ask: LocalAsk, run: Extract<RunModel, { source: "browser" }>, targets?: () => DecisionTargets): Complete {
  let turn = 0;
  const model = { engine: run.engine, model: run.model, kind: "chat", dtype: run.dtype };
  return async (request, _signal, hooks): Promise<ChatReply> => {
    turn += 1;
    const sent = async (body: object): Promise<object> => (hooks ? hooks.payload(body) : body);
    const actions = toolRounds(request.messages) < TOOL_ROUNDS ? decisionTools(request.tools, targets?.()) : [];
    if (!actions.length) {
      const text = await ask(await sent({ op: "chat", ...model, messages: textOnly(request), maxTokens: 64 }));
      return { text: typeof text === "string" ? text.trim() : "", calls: [] };
    }
    const tools = [...actions, REPLY];
    const decision = await ask(await sent({ op: "decide", ...model, messages: textOnly(request, decisionPrompt(tools)), tools, maxTokens: 60 })) as Decision;
    return decision.name === REPLY.name
      ? { text: decision.arguments.text ?? "", calls: [] }
      : { text: "", calls: [{ id: "call-" + turn, name: decision.name, arguments: decision.arguments }] };
  };
}

const endpointModel = (run: { provider: string; model: string; baseUrl?: string }) => ({
  id: run.model, name: run.model, api: "openai-completions", provider: run.provider, baseUrl: run.baseUrl ?? "", reasoning: false,
  input: ["text"], cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, contextWindow: 32768, maxTokens: 1024,
});

/** The Pi model, key and stream function for one configured model. */
export async function modelSource(mind: SocietyModule, run: RunModel, world: { agents: readonly AgentMindSpec[]; places: readonly MindPlace[]; targets?: (agentId: string) => DecisionTargets }, local: LocalAsk | null): Promise<ModelSource> {
  switch (run.source) {
    case "test":
      return { model: mind.registerFauxProvider().getModel(), key: "", stream: (spec) => fakeStream(mind, spec, world.agents, world.places) };
    case "hosted":
      return { model: await mind.resolveBrowserModel({ provider: run.provider, model: run.model }), key: run.key, stream: () => mind.streamSimple };
    case "endpoint":
      return {
        model: endpointModel(run), key: run.key,
        stream: () => chatStream(mind, { api: "openai-completions", provider: run.provider, model: run.model },
          endpointComplete(run.baseUrl, run.key, run.model, fetch, { ...(run.headers && { headers: run.headers }), ...(run.historyWakes && { historyWakes: run.historyWakes }) })),
      };
    case "browser": {
      if (!local) throw Error("Browser models need the models worker; start the run from the page.");
      return {
        model: endpointModel(run), key: "",
        stream: (spec) => chatStream(mind, { api: "browser", provider: run.provider, model: run.model }, localComplete(local, run, spec && world.targets ? () => world.targets?.(spec.id) ?? { fields: {} } : undefined)),
      };
    }
  }
}
