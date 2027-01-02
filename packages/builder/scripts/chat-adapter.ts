// Daimon's model turns over an OpenAI-style chat call. A society session hands Pi a stream function; this one turns
// Pi's context (system prompt, messages, tools) into OpenAI chat messages, asks a `complete` function for one reply
// and hands Pi back one finished assistant message. Endpoints that speak the OpenAI API get the tools natively (a
// reply with <tool_call> blocks is read too); browser models fill in one decision instead (`chat-decision.ts`).
import type { EventStream, StreamFn } from "./society-payload.ts";

export interface ChatToolCall { id: string; name: string; arguments: Record<string, unknown> }
export type ChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string; tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[] }
  | { role: "tool"; content: string; tool_call_id: string };
export interface ChatTool { type: "function"; function: { name: string; description: string; parameters: unknown } }
export interface ChatRequest { messages: ChatMessage[]; tools: ChatTool[] }
/** usage: the tokens the provider reported for the call, including prompt-cache read/write tokens when available. */
export interface ChatReply { text: string; calls: ChatToolCall[]; usage?: { input: number; output: number; cacheRead?: number; cacheWrite?: number }; skipped?: boolean }
/** Pi's provider seams: the exact request sent (a hook may replace it) and the response status, as Daimon captures them. */
export interface ProviderHooks { payload: (body: object) => Promise<object>; response: (status: number, headers: Record<string, string>) => Promise<void> }
export type Complete = (request: ChatRequest, signal?: AbortSignal, hooks?: ProviderHooks) => Promise<ChatReply>;

interface PiPart { type?: string; text?: string; id?: string; name?: string; arguments?: unknown }
interface PiMessage { role: string; content?: unknown; toolCallId?: string }
export interface PiContext { systemPrompt?: string; messages?: PiMessage[]; tools?: { name: string; description?: string; parameters?: unknown }[] }

// After this many tool rounds in one wake, a model is asked for its closing line with no tools offered,
// so a model that keeps calling tools cannot hold a turn open forever.
export const TOOL_ROUNDS = 3;

const partsOf = (content: unknown): PiPart[] =>
  typeof content === "string" ? [{ type: "text", text: content }] : Array.isArray(content) ? (content as PiPart[]) : [];
const textOf = (content: unknown): string => partsOf(content).map((part) => (part.type === "text" ? part.text ?? "" : "")).join("");

/** Pi's context as OpenAI chat messages and tools. */
export function chatRequest(context: PiContext): ChatRequest {
  const messages: ChatMessage[] = context.systemPrompt ? [{ role: "system", content: context.systemPrompt }] : [];
  for (const message of context.messages ?? []) {
    if (message.role === "user") messages.push({ role: "user", content: textOf(message.content) });
    else if (message.role === "toolResult") messages.push({ role: "tool", content: textOf(message.content), tool_call_id: message.toolCallId ?? "" });
    else if (message.role === "assistant") {
      const parts = partsOf(message.content);
      const calls = parts.filter((part) => part.type === "toolCall").map((part) => ({
        id: part.id ?? "", type: "function" as const, function: { name: part.name ?? "", arguments: JSON.stringify(part.arguments ?? {}) },
      }));
      messages.push({ role: "assistant", content: textOf(parts.filter((part) => part.type === "text")), ...(calls.length && { tool_calls: calls }) });
    }
  }
  const tools = (context.tools ?? []).map((tool) => ({
    type: "function" as const, function: { name: tool.name, description: tool.description ?? "", parameters: tool.parameters ?? { type: "object" } },
  }));
  return { messages, tools };
}

/** Tool rounds since the last user message. */
export const toolRounds = (messages: readonly ChatMessage[]): number => {
  let rounds = 0;
  for (let i = messages.length - 1; i >= 0 && messages[i]?.role !== "user"; i -= 1) if (messages[i]?.role === "assistant") rounds += 1;
  return rounds;
};

/** The current wake: the system prompt, the last user message and the rounds after it. A session's history grows
 * every wake and would soon overflow a local model's context (Ollama serves 4096 tokens by default and refuses
 * more), while what an agent should keep reaches each wake through its memory and what it heard. */
export function currentWake(messages: readonly ChatMessage[]): ChatMessage[] {
  let wake = messages.length;
  while (wake > 0 && messages[wake - 1]?.role !== "user") wake -= 1;
  return messages.filter((item, index) => item.role === "system" || index >= wake - 1);
}

/** Bounded chunked wake history for frontier endpoints: preserves the static system prompt and grows monotonically
 * across wakes (for high server-side prefix-cache hit rates), compacting in deterministic wake chunks once `maxWakes`
 * is exceeded so 24h+ runs never overflow context. */
export function boundedHistory(messages: readonly ChatMessage[], maxWakes = 6, keepWakes = 3): ChatMessage[] {
  const system: ChatMessage[] = [];
  const wakes: ChatMessage[][] = [];
  for (const item of messages) {
    if (item.role === "system") { system.push(item); continue; }
    if (item.role === "user" || !wakes.length) wakes.push([item]);
    else wakes[wakes.length - 1]!.push(item);
  }
  const cap = Math.max(1, maxWakes), keep = Math.max(1, Math.min(keepWakes, cap));
  if (wakes.length <= cap) return [...system, ...wakes.flat()];
  const step = Math.max(1, cap - keep + 1);
  const drop = Math.floor((wakes.length - keep) / step) * step;
  return [...system, ...wakes.slice(drop).flat()];
}

const WAKE_SPLIT = /\n*Wake event:\s*\n+/;
const WAKE_ENVELOPE = /^## Wake\n(?:[a-z_]+:[^\n]*\n)+\n*/i;
const MEM_HEADER = /^(?:## Memory context|Agent:|Active scope:|Active room:)/i;
const MEM_META = /^- (?:agent:[^\n]+|[^\n]*memory\.[^\n]+)\n/i;

/** Strips repeated Daimon `## Memory context` dumps and static `## Wake` protocol headers forward-only over a retained
 * history window: unique memories appear once on the first wake of the window (and only genuinely new memories on
 * later wakes), keeping every earlier message byte-identical across turns so server-side prefix caches stay warm. */
export function compactWakeHistory(messages: readonly ChatMessage[]): ChatMessage[] {
  const seen = new Set<string>();
  let anchored = false;
  return messages.map((msg) => {
    if (msg.role !== "user") return msg;
    const raw = msg.content;
    const hasMem = raw.startsWith("## Memory context");
    const split = WAKE_SPLIT.exec(raw);
    if (!hasMem && !split && !WAKE_ENVELOPE.test(raw)) return msg;
    const memPart = split && hasMem ? raw.slice(0, split.index) : "";
    const afterSplit = split ? raw.slice(split.index + split[0].length) : raw;
    const body = afterSplit.replace(WAKE_ENVELOPE, "").trim();
    const fresh: string[] = [];
    if (memPart) {
      for (const block of memPart.split(/\n{2,}/)) {
        const trimmed = block.trim();
        if (!trimmed || MEM_HEADER.test(trimmed)) continue;
        const text = trimmed.replace(MEM_META, "").trim();
        if (!text || seen.has(text)) continue;
        seen.add(text);
        fresh.push(text);
      }
    }
    const isFirst = !anchored;
    anchored = true;
    const normBody = body.replace(/[“”"]/g, '"');
    const visibleFresh = isFirst
      ? fresh
      : fresh.filter((entry) => {
        const quoted = /"([^"]{12,})"/.exec(entry)?.[1];
        return !(quoted && normBody.includes(quoted));
      });
    const content = isFirst
      ? (visibleFresh.length ? "Memories:\n" + visibleFresh.map((entry) => "- " + entry).join("\n") + "\n\n" + body : body)
      : (visibleFresh.length ? "New memory: " + visibleFresh.join(" | ") + "\n" + body : body);
    return { ...msg, content };
  });
}

/** Text-only chat messages for small models, over the current wake only: `extra` ends the system prompt, earlier
 * actions read as decision JSON and tool results as user text. */
export function textOnly(request: ChatRequest, extra = "") {
  return decisionMessages(currentWake(request.messages), extra);
}

/** Keep the caller's chosen history window when converting native actions. */
export function decisionMessages(messages: readonly ChatMessage[], extra: string): { role: "system" | "user" | "assistant"; content: string }[] {
  const out: { role: "system" | "user" | "assistant"; content: string }[] = [];
  if (messages[0]?.role !== "system" && extra) out.push({ role: "system", content: extra.trim() });
  for (const message of messages) {
    if (message.role === "system") out.push({ role: "system", content: message.content + extra });
    else if (message.role === "tool") out.push({ role: "user", content: "Result: " + message.content });
    else if (message.role === "assistant") {
      const calls = (message.tool_calls ?? []).map((call) => JSON.stringify({ name: call.function.name, arguments: JSON.parse(call.function.arguments || "{}") as unknown }));
      out.push({ role: "assistant", content: [message.content, ...calls].filter(Boolean).join("\n") });
    } else out.push({ role: message.role, content: message.content });
  }
  // Two user turns in a row confuse small chat templates: tool results after a user line join it.
  return out.reduce<typeof out>((merged, message) => {
    const last = merged[merged.length - 1];
    if (last && last.role === message.role && message.role !== "system") last.content += "\n" + message.content;
    else merged.push({ ...message });
    return merged;
  }, []);
}

const CALL = /<tool_call>\s*([\s\S]*?)\s*(?:<\/tool_call>|$)/g;

/** Tool calls a small model wrote as <tool_call> blocks (or one bare JSON call), and the text around them. */
export function parseToolCalls(text: string, known: readonly string[], turn = 0): ChatReply {
  const calls: ChatToolCall[] = [];
  const take = (raw: string): boolean => {
    try {
      const parsed = JSON.parse(raw) as { name?: unknown; arguments?: unknown; parameters?: unknown };
      const args = parsed.arguments ?? parsed.parameters ?? {};
      if (typeof parsed.name !== "string" || !known.includes(parsed.name) || typeof args !== "object" || args === null) return false;
      calls.push({ id: "call-" + turn + "-" + calls.length, name: parsed.name, arguments: args as Record<string, unknown> });
      return true;
    } catch { return false; }
  };
  let rest = text.replace(CALL, (whole, body: string) => (take(body) ? "" : whole));
  const bare = rest.trim();
  if (!calls.length && bare.startsWith("{") && bare.endsWith("}") && take(bare)) rest = "";
  return { text: rest.trim(), calls };
}

interface StreamParts {
  createAssistantMessageEventStream: () => EventStream;
}

const USAGE = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } };

/** A Pi stream function over one `complete` call per model turn. */
export function chatStream(mind: StreamParts, source: { api: string; provider: string; model: string }, complete: Complete): StreamFn {
  let turn = 0;
  return (model, context, options) => {
    turn += 1;
    const stream = mind.createAssistantMessageEventStream();
    const signal = options && typeof options === "object" && "signal" in options && options.signal instanceof AbortSignal ? options.signal : undefined;
    const message = (content: unknown[], stopReason: string, errorMessage?: string, used?: ChatReply["usage"]) => ({
      role: "assistant", content, api: source.api, provider: source.provider, model: source.model, stopReason, timestamp: Date.now(),
      usage: used
        ? {
          ...USAGE,
          input: used.input,
          output: used.output,
          cacheRead: used.cacheRead ?? 0,
          cacheWrite: used.cacheWrite ?? 0,
          totalTokens: used.input + used.output,
        }
        : USAGE,
      ...(errorMessage && { errorMessage }),
    });
    const seams = (options && typeof options === "object" ? options : {}) as { onPayload?: (payload: unknown, model: unknown) => unknown; onResponse?: (response: unknown, model: unknown) => unknown };
    const hooks: ProviderHooks = {
      payload: async (body) => ((await seams.onPayload?.(body, model)) as object | undefined) ?? body,
      response: async (status, headers) => { await seams.onResponse?.({ status, headers }, model); },
    };
    void complete(chatRequest(context as PiContext), signal, hooks).then((reply) => {
      const content = [
        ...(reply.text ? [{ type: "text", text: reply.text }] : []),
        ...reply.calls.map((call) => ({ type: "toolCall", id: call.id || "call-" + turn, name: call.name, arguments: call.arguments })),
      ];
      const done = {
        ...message(content.length ? content : [{ type: "text", text: "" }], reply.calls.length ? "toolUse" : "stop", undefined, reply.usage),
        ...(reply.skipped && { skipped: true }),
      };
      stream.push({ type: "done", reason: reply.calls.length ? "toolUse" : "stop", message: done });
      stream.end(done);
    }, (error: unknown) => {
      const failed = message([], signal?.aborted ? "aborted" : "error", error instanceof Error ? error.message : String(error));
      stream.push({ type: "error", reason: failed.stopReason, error: failed });
      stream.end(failed);
    });
    return stream;
  };
}
