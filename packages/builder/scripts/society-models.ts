// Where a society session's model turns go. Hosted providers go through Daimon's own catalog and transports;
// OpenAI-compatible endpoints and browser models go through the chat adapter; the test model is the fake stream.
import { inputWording, type InputWording } from "@noopolis/model";
import { actionFormat, type StructuredActions } from "./society-action-format.ts";
import { hash, type AgentMindSpec, type MindPlace } from "./society-bodies.ts";
import { boundedHistory, chatStream, compactWakeHistory, currentWake, parseToolCalls, textOnly, toolRounds, TOOL_ROUNDS, type ChatMessage, type ChatReply, type ChatTool, type Complete } from "./chat-adapter.ts";
import { decisionPrompt, decisionTools, REPLY, type Decision, type DecisionTargets } from "./chat-decision.ts";
import { retryAfterMs, sendWithBackoff, type ProviderWait } from "./society-retry.ts";
import { REVIEW_SPEECH } from "./society-turn-evidence.ts";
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

/** The shortest history immediately after a chunk is evicted. A full
 * description of the current room has to fit inside that interval. */
function retainedWakes(size = 1) {
  return Math.max(1, Math.min(size, 6, Math.max(3, Math.floor(size / 2))));
}

function endpointHistory(model: string, configured?: number) {
  return configured ?? (/(?:claude|gpt-|o[134](?:-|$)|codex|gemini)/i.test(model) ? 16 : 1);
}

export function roomWindow(run: RunModel | undefined) {
  return run?.source === "endpoint" && { anchorEvery: retainedWakes(endpointHistory(run.model, run.historyWakes)), ...(run.structuredActions && { structured: true }) };
}

export interface EndpointOptions {
  structuredActions?: StructuredActions | undefined;
  /** Extra HTTP headers forwarded on every call (e.g. `X-Caller` for subproxy telemetry attribution). */
  headers?: Record<string, string> | undefined;
  /** When > 1, sends chunked bounded wake history (`boundedHistory`) instead of `currentWake` to preserve prefix caches. */
  historyWakes?: number | undefined;
  /** Retry attempts on transient HTTP 429/5xx or network errors (defaults to 3 on real `fetch`, 0 on custom test `send`). */
  retries?: number | undefined;
  providerWait?: ProviderWait | undefined;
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

const COMPACT_DESC: Readonly<Record<string, string>> = {
  read: "Check earlier information. Omit from for unread items.",
  say: "Speak aloud here (volume: shout across a distance, normal nearby), text (on:'phone', to:'@name', words only, no attachments), or post (on:'Agora').",
  go: "Walk to a listed place, spot, or transit line.",
  leave: "Step outside or get off transit.",
  wait: "Stay quiet/busy (optional 'for': time or event).",
  use: "Use a listed thing/action. For flexible work you can choose the duration, e.g. 'read for 12 min'.",
  hand: "Offer held item to '@name' next to you, or put it down (to:'here', 'door', or a nearby surface).",
  take: "Take an offered or nearby item, or pick from this shelf into your basket.",
};

const COMPACT_PARAM: Readonly<Record<string, string>> = {
  from: "source name", text: "line to say", to: "@name or destination", on: "'phone' or network",
  volume: "whisper, normal, or shout", for: "time or event", thing: "thing or item name",
  action: "listed action, optional for N min where shown", item: "item or 'cash N'",
};

function compactParams(parameters: unknown, verb: string): unknown {
  if (!parameters || typeof parameters !== "object") return parameters;
  const schema = parameters as { type?: unknown; required?: unknown; properties?: Record<string, Record<string, unknown>> };
  if (!schema.properties || typeof schema.properties !== "object") return parameters;
  const properties: Record<string, Record<string, unknown>> = {};
  for (const [key, prop] of Object.entries(schema.properties)) {
    const clean: Record<string, unknown> = { type: prop["type"] ?? "string" };
    if (Array.isArray(prop["enum"])) clean["enum"] = prop["enum"];
    const desc = key === "from" && verb === "read" ? "'here' (recent speech), 'signs', 'phone', or a reachable network name"
      : COMPACT_PARAM[key] ?? (typeof prop["description"] === "string" ? prop["description"] : undefined);
    if (desc) clean["description"] = desc;
    properties[key] = clean;
  }
  return { type: schema.type ?? "object", ...(Array.isArray(schema.required) && schema.required.length ? { required: schema.required } : {}), properties };
}

export function compactTools(tools: readonly ChatTool[]): ChatTool[] {
  return tools.map((tool) => {
    const short = COMPACT_DESC[tool.function.name];
    return short ? { ...tool, function: { ...tool.function, description: short, parameters: compactParams(tool.function.parameters, tool.function.name) } } : tool;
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
  if (!results.size || idx < 0 || [...results.values()].includes(REVIEW_SPEECH)) return false;
  const assistant = messages[idx];
  if (!assistant || assistant.role !== "assistant" || !assistant.tool_calls?.length) return false;
  for (const call of assistant.tool_calls) {
    const name = call.function.name;
    const text = results.get(call.id) ?? "";
    if (name === "wait" && text.startsWith("You wait")) return true;
    if (name === "say" && /^(?:Said aloud|Sent to |Posted on )/.test(text)) return true;
    if (name === "leave" && /^You (?:step out|get off)/.test(text)) return true;
    if (name === "go" && /^(?:On the way to |You ride on|You walk to |You walk into )/.test(text)) return true;
    if (name === "use" && /^(?:Paid \$|You (?:start to |boil|make|cook|heat|check|get|wash|brush|take|sleep|nap|lie|read|watch|turn|rest|use|write|sew|hem|draw|sketch|eat|unpack|drink|sit|pour|put reserved|set aside|point out ))/i.test(text)) return true;
    if (name === "take" && /^You (?:put |start to pour |pour cup )/i.test(text)) return true;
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
      if (spoke) continue;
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
    const keep = retainedWakes(options?.historyWakes);
    const rawMessages = options?.historyWakes && options.historyWakes > 1
      ? boundedHistory(request.messages, options.historyWakes, keep)
      : currentWake(request.messages);
    const messages = fastClose ? compactWakeHistory(rawMessages) : rawMessages;
    const sys = messages.find((m) => m.role === "system")?.content;
    const cacheKey = sys && supportsPromptCacheKey(model) ? "noopolis-" + hash(model + "\0" + sys).toString(16) : undefined;
    const format = actionFormat(options?.structuredActions, tools, messages, turn);
    const payload: object = { model, ...(format?.request ?? { messages, ...(tools.length && { tools }) }), ...(cacheKey && { prompt_cache_key: cacheKey }), stream: false };
    const bodyText = JSON.stringify(hooks ? await hooks.payload(payload) : payload);
    const url = baseUrl.replace(/\/+$/, "") + "/chat/completions";
    const headers = { ...options?.headers, "content-type": "application/json", ...(key && { authorization: "Bearer " + key }) };
    const response = await sendWithBackoff(send, url, { method: "POST", headers, body: bodyText, ...(signal && { signal }) },
      maxRetries, options?.providerWait);
    await hooks?.response(response.status, headerRecord(response.headers));
    if (!response.ok) {
      const pause = retryAfterMs(response);
      if (pause) {
        await response.body?.cancel().catch(() => undefined);
        throw Error("The endpoint answered " + response.status + " (retry after " + Math.ceil(pause / 1000) + "s)");
      }
      throw Error("The endpoint answered " + response.status + ": " + (await response.text()).slice(0, 200));
    }
    const body = await response.json() as { usage?: EndpointUsage; choices?: { message?: { content?: string | null; tool_calls?: { id?: string; function?: { name?: string; arguments?: string } }[] } }[] };
    const parsedUsage = parseEndpointUsage(body.usage);
    const usage = parsedUsage && { usage: parsedUsage };
    const message = body.choices?.[0]?.message;
    if (format) {
      const choice = format.parse(typeof message?.content === "string" ? message.content : "");
      const call = choice.calls[0], observe = options?.structuredActions?.spoken;
      if (observe && call?.name === "say" && !call.arguments.on && typeof call.arguments.text === "string") {
        const said = call.arguments.text.trim();
        // Count what was actually sent after any payload hook. No request
        // contents, headers or credentials are forwarded to the recorder.
        const match = inputWording(said, JSON.parse(bodyText) as unknown);
        if (match) observe(said, match);
      }
      return { ...choice, ...usage };
    }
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
    // Free-form text can contain private deliberation and quotations. Only a requested tool can speak aloud.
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
export async function modelSource(mind: SocietyModule, run: RunModel, world: {
  agents: readonly AgentMindSpec[]; places: readonly MindPlace[]; targets?: (agentId: string) => DecisionTargets;
  submitted?: (agent: string, text: string, evidence: InputWording) => void;
}, local: LocalAsk | null): Promise<ModelSource> {
  switch (run.source) {
    case "test":
      return { model: mind.registerFauxProvider().getModel(), key: "", stream: (spec) => fakeStream(mind, spec, world.agents, world.places) };
    case "hosted":
      return { model: await mind.resolveBrowserModel({ provider: run.provider, model: run.model }), key: run.key, stream: () => mind.streamSimple };
    case "endpoint": {
      const historyWakes = endpointHistory(run.model, run.historyWakes);
      return {
        model: endpointModel(run), key: run.key,
        stream: (spec) => chatStream(mind, { api: "openai-completions", provider: run.provider, model: run.model },
          endpointComplete(run.baseUrl, run.key, run.model, fetch, { headers: run.headers, historyWakes, providerWait: run.providerWait, fastClose: true,
            structuredActions: run.structuredActions && spec ? { ...run.structuredActions,
              actor: [spec.name, spec.age, spec.role].filter(v => v !== undefined && v !== "").join(", "), seed: run.structuredActions.seed + "/" + spec.id,
              ...(world.submitted && { spoken: (text, evidence) => world.submitted?.(spec.id, text, evidence) }),
              targets: () => world.targets?.(spec.id) ?? { fields: {} } } : undefined })),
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
