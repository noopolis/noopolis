// Where a society session's model turns go. Hosted providers go through Daimon's own catalog and transports;
// OpenAI-compatible endpoints and browser models go through the chat adapter; the test model is the fake stream.
import { hash, type AgentMindSpec, type MindPlace } from "./society-bodies.ts";
import { boundedHistory, chatStream, compactWakeHistory, currentWake, parseToolCalls, textOnly, toolRounds, TOOL_ROUNDS, type ChatMessage, type ChatReply, type ChatTool, type Complete } from "./chat-adapter.ts";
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
  /** Retry attempts on transient HTTP 429/5xx or network errors (defaults to 3 on real `fetch`, 0 on custom test `send`). */
  retries?: number | undefined;
  /** When true, ends a wake locally (0 tokens) right after a terminal verb (`say`/`wait`/`go`/`leave`) or max rounds,
   * avoiding wasted closing-narration HTTP turns and Anthropic cache busts, and compacts verbose tool descriptions. */
  fastClose?: boolean | undefined;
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

const RETRY_STATUS = new Set([408, 429, 500, 502, 503, 504]);
const sleep = (ms: number, signal?: AbortSignal): Promise<void> => new Promise((resolve, reject) => {
  if (signal?.aborted) { reject(signal.reason ?? Error("Aborted")); return; }
  const timer = setTimeout(() => { signal?.removeEventListener("abort", onAbort); resolve(); }, ms);
  const onAbort = (): void => { clearTimeout(timer); reject(signal?.reason ?? Error("Aborted")); };
  signal?.addEventListener("abort", onAbort, { once: true });
});

const COMPACT_DESC: Readonly<Record<string, string>> = {
  read: "Check older history (new speech, signs, texts, and Agora posts arrive in wakes automatically).",
  say: "Speak aloud here, text (on:'phone', to:'@name'), or post (on:'Agora').",
  go: "Walk to a listed place, spot, or transit line.",
  leave: "Step outside or get off transit.",
  wait: "Stay quiet/busy (optional 'for': time or event).",
  use: "Use a listed thing/item action with exact names.",
  hand: "Hand held item to '@name' next to you, or leave down (to:'door').",
  take: "Take an offered or left item here.",
};

const COMPACT_PARAM: Readonly<Record<string, string>> = {
  from: "source name", text: "line to say", to: "@name or destination", on: "'phone' or network",
  volume: "whisper, normal, or shout", for: "time or event", thing: "thing or item name",
  action: "exact action name", item: "item or 'cash N'",
};

function compactParams(parameters: unknown): unknown {
  if (!parameters || typeof parameters !== "object") return parameters;
  const schema = parameters as { type?: unknown; required?: unknown; properties?: Record<string, Record<string, unknown>> };
  if (!schema.properties || typeof schema.properties !== "object") return parameters;
  const properties: Record<string, Record<string, unknown>> = {};
  for (const [key, prop] of Object.entries(schema.properties)) {
    const clean: Record<string, unknown> = { type: prop["type"] ?? "string" };
    if (Array.isArray(prop["enum"])) clean["enum"] = prop["enum"];
    const desc = COMPACT_PARAM[key] ?? (typeof prop["description"] === "string" ? prop["description"] : undefined);
    if (desc) clean["description"] = desc;
    properties[key] = clean;
  }
  return { type: schema.type ?? "object", ...(Array.isArray(schema.required) && schema.required.length ? { required: schema.required } : {}), properties };
}

export function compactTools(tools: readonly ChatTool[]): ChatTool[] {
  return tools.map((tool) => {
    const short = COMPACT_DESC[tool.function.name];
    return short ? { ...tool, function: { ...tool.function, description: short, parameters: compactParams(tool.function.parameters) } } : tool;
  });
}

/** True when the latest tool round in this wake executed a terminal verb cleanly (no closing narration needed). */
export function isTerminalRound(messages: readonly ChatMessage[]): boolean {
  let idx = messages.length - 1;
  const results = new Map<string, string>();
  while (idx >= 0 && messages[idx]?.role === "tool") {
    const msg = messages[idx]!;
    if (msg.role === "tool") results.set(msg.tool_call_id, msg.content);
    idx -= 1;
  }
  if (!results.size || idx < 0) return false;
  const assistant = messages[idx];
  if (!assistant || assistant.role !== "assistant" || !assistant.tool_calls?.length) return false;
  for (const call of assistant.tool_calls) {
    const name = call.function.name;
    const text = results.get(call.id) ?? "";
    if (name === "wait" && text.startsWith("You wait")) return true;
    if (name === "say" && /^(?:Said aloud|Sent to |Posted on )/.test(text)) return true;
    if (name === "leave" && /^You (?:step out|get off)/.test(text)) return true;
    if (name === "go" && /^(?:On the way to |You ride on|You walk to |You walk into )/.test(text)) return true;
    if (name === "use" && /^(?:Paid \$|You (?:start to |boil|make|cook|heat|check|get|wash|brush|take|sleep|nap|lie|read|watch|turn|rest|use|write|sew|hem|draw|sketch|eat|unpack|drink|sit|pour|put reserved|set aside))/i.test(text)) return true;
    if (name === "take" && /^You (?:put |take )/i.test(text)) return true;
  }
  return false;
}

/** Enforces physical embodiment within one 0-second LLM turn: no multi-room teleports or chained uses+moves in 0s. */
export function serializeTurnCalls<T extends { name: string; arguments: Record<string, unknown> }>(calls: readonly T[]): T[] {
  if (calls.length <= 1) return [...calls];
  const out: T[] = [];
  let moved = false, used = false, took = false, spoke = false;
  for (const call of calls) {
    if (moved) break;
    if (call.name === "wait" && (spoke || used || took)) break;
    if (call.name === "go" || call.name === "leave" || call.name === "wait") {
      if (used || took) break;
      out.push(call);
      moved = true;
      break;
    }
    if (call.name === "say") {
      out.push(call);
      spoke = true;
      continue;
    }
    if (call.name === "use") {
      const act = String(call.arguments["action"] ?? "");
      const isCollect = /collect|reserved/i.test(act);
      if (used && !/pay\s+basket/i.test(act)) continue;
      out.push(call);
      if (!isCollect) used = true;
      continue;
    }
    if (call.name === "take") {
      out.push(call);
      took = true;
      continue;
    }
    out.push(call);
  }
  return out.length ? out : [calls[0]!];
}

/** One OpenAI-compatible chat call, tools sent natively; a reply that writes <tool_call> blocks is read too. */
export function endpointComplete(baseUrl: string, key: string, model: string, send: typeof fetch = fetch, options?: EndpointOptions): Complete {
  let turn = 0;
  const maxRetries = options?.retries ?? (send === fetch ? 3 : 0);
  const fastClose = options?.fastClose === true;
  return async (request, signal, hooks) => {
    turn += 1;
    const rounds = toolRounds(request.messages);
    if (fastClose && (rounds >= TOOL_ROUNDS || isTerminalRound(request.messages))) {
      return { text: "Done.", calls: [], skipped: true };
    }
    const rawTools = rounds < TOOL_ROUNDS ? request.tools : [];
    const tools = fastClose ? compactTools(rawTools) : rawTools;
    const keep = options?.historyWakes ? Math.min(6, Math.max(3, Math.floor(options.historyWakes / 2))) : 3;
    const rawMessages = options?.historyWakes && options.historyWakes > 1
      ? boundedHistory(request.messages, options.historyWakes, keep)
      : currentWake(request.messages);
    const messages = fastClose ? compactWakeHistory(rawMessages) : rawMessages;
    const sys = messages.find((m) => m.role === "system")?.content;
    const cacheKey = sys && supportsPromptCacheKey(model) ? "noopolis-" + hash(model + "\0" + sys).toString(16) : undefined;
    const payload: object = { model, messages, ...(tools.length && { tools }), ...(cacheKey && { prompt_cache_key: cacheKey }), stream: false };
    const bodyText = JSON.stringify(hooks ? await hooks.payload(payload) : payload);
    const url = baseUrl.replace(/\/+$/, "") + "/chat/completions";
    const headers = { ...options?.headers, "content-type": "application/json", ...(key && { authorization: "Bearer " + key }) };
    let response: Response | undefined;
    let lastErr: unknown;
    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      try {
        response = await send(url, { method: "POST", headers, body: bodyText, ...(signal && { signal }) });
        if (response.ok || !RETRY_STATUS.has(response.status) || attempt === maxRetries) break;
        await response.text().catch(() => "");
      } catch (error) {
        lastErr = error;
        if (signal?.aborted || attempt === maxRetries) throw error;
      }
      await sleep(500 * Math.pow(2, attempt), signal);
    }
    if (!response) throw lastErr instanceof Error ? lastErr : Error("Endpoint request failed.");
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
    if (calls.length) return { text, calls: fastClose ? serializeTurnCalls(calls) : calls, ...usage };
    // On the closing turn no tool runs, but a model that still writes a call block must not speak it as its line.
    const parsed = parseToolCalls(text, request.tools.map((tool) => tool.function.name), turn);
    if (fastClose && rounds === 0 && !parsed.calls.length && tools.some((t) => t.function.name === "say")) {
      const lastUser = [...messages].reverse().find((m) => m.role === "user")?.content ?? "";
      const hasPeer = /^People:\s*(?!none\b)/mi.test(lastUser) || /\b(?:passing on|passing in|said:\s*[“"])/i.test(lastUser);
      const quoted = /["“]([^"”\n]{2,240})["”]/.exec(parsed.text)?.[1]?.trim();
      if (hasPeer && quoted) {
        return { text: "", calls: [{ id: "call-" + turn + "-say", name: "say", arguments: { text: quoted } }], ...usage };
      }
    }
    const finalCalls = fastClose ? serializeTurnCalls(parsed.calls) : parsed.calls;
    return { ...(tools.length ? { text: parsed.text, calls: finalCalls } : { text: parsed.text, calls: [] }), ...usage };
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
    case "endpoint": {
      const historyWakes = run.historyWakes ?? (/(?:claude|gpt-|o[134](?:-|$)|codex|gemini)/i.test(run.model) ? 16 : undefined);
      return {
        model: endpointModel(run), key: run.key,
        stream: () => chatStream(mind, { api: "openai-completions", provider: run.provider, model: run.model },
          endpointComplete(run.baseUrl, run.key, run.model, fetch, { ...(run.headers && { headers: run.headers }), ...(historyWakes && { historyWakes }), fastClose: true })),
      };
    }
    case "browser": {
      if (!local) throw Error("Browser models need the models worker; start the run from the page.");
      return {
        model: endpointModel(run), key: "",
        stream: (spec) => chatStream(mind, { api: "browser", provider: run.provider, model: run.model }, localComplete(local, run, spec && world.targets ? () => world.targets?.(spec.id) ?? { fields: {} } : undefined)),
      };
    }
  }
}
