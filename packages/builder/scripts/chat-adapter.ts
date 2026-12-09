// Daimon's model turns over an OpenAI-style chat call. A society session hands Pi a stream function; this one turns
// Pi's context (system prompt, messages, tools) into OpenAI chat messages, asks a `complete` function for one reply
// and hands Pi back one finished assistant message. Browser engines get the tools written into the system prompt
// and answer with <tool_call> blocks (the Hermes format small chat models are trained on); endpoints that speak the
// OpenAI API get the tools natively.
import type { EventStream, StreamFn } from "./society-payload.ts";

export interface ChatToolCall { id: string; name: string; arguments: Record<string, unknown> }
export type ChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string; tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[] }
  | { role: "tool"; content: string; tool_call_id: string };
export interface ChatTool { type: "function"; function: { name: string; description: string; parameters: unknown } }
export interface ChatRequest { messages: ChatMessage[]; tools: ChatTool[] }
export interface ChatReply { text: string; calls: ChatToolCall[] }
export type Complete = (request: ChatRequest, signal?: AbortSignal) => Promise<ChatReply>;

interface PiPart { type?: string; text?: string; id?: string; name?: string; arguments?: unknown }
interface PiMessage { role: string; content?: unknown; toolCallId?: string }
interface PiContext { systemPrompt?: string; messages?: PiMessage[]; tools?: { name: string; description?: string; parameters?: unknown }[] }

// After this many tool rounds in one wake, a small model is asked for its closing line with no tools offered,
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

const signature = (parameters: unknown): string => {
  const schema = parameters as { properties?: Record<string, { type?: string }>; required?: string[] } | undefined;
  return Object.entries(schema?.properties ?? {}).map(([name, value]) => name + (schema?.required?.includes(name) ? "" : "?") + ": " + (value.type ?? "any")).join(", ");
};

/** The tools written into the system prompt, one line each, for small models that only read text. */
export function toolPrompt(tools: readonly ChatTool[]): string {
  if (!tools.length) return "";
  const listed = tools.map((tool) => "- " + tool.function.name + "(" + signature(tool.function.parameters) + "): " + tool.function.description).join("\n");
  return "\n\n# Tools\n" + listed + "\n\nTo use a tool, reply with only:\n<tool_call>\n{\"name\": \"world_go\", \"arguments\": {\"place\": \"...\"}}\n</tool_call>"
    + "\nOtherwise reply with one short sentence saying what you do.";
}

/** Text-only chat messages with the tools in the system prompt and tool results as user text. */
export function textOnly(request: ChatRequest): { role: "system" | "user" | "assistant"; content: string }[] {
  const offered = toolRounds(request.messages) < TOOL_ROUNDS ? request.tools : [];
  const out: { role: "system" | "user" | "assistant"; content: string }[] = [];
  const extra = toolPrompt(offered);
  if (request.messages[0]?.role !== "system" && extra) out.push({ role: "system", content: extra.trim() });
  for (const message of request.messages) {
    if (message.role === "system") out.push({ role: "system", content: message.content + extra });
    else if (message.role === "tool") out.push({ role: "user", content: "<tool_response>\n" + message.content + "\n</tool_response>" });
    else if (message.role === "assistant") {
      const calls = (message.tool_calls ?? []).map((call) => "<tool_call>\n" + JSON.stringify({ name: call.function.name, arguments: JSON.parse(call.function.arguments || "{}") as unknown }) + "\n</tool_call>");
      out.push({ role: "assistant", content: [message.content, ...calls].filter(Boolean).join("\n") });
    } else out.push({ role: message.role, content: message.content });
  }
  // Two user turns in a row confuse small chat templates: tool responses after a user line join it.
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
  return (_model, context, options) => {
    turn += 1;
    const stream = mind.createAssistantMessageEventStream();
    const signal = options && typeof options === "object" && "signal" in options && options.signal instanceof AbortSignal ? options.signal : undefined;
    const message = (content: unknown[], stopReason: string, errorMessage?: string) => ({
      role: "assistant", content, api: source.api, provider: source.provider, model: source.model, usage: USAGE, stopReason, timestamp: Date.now(),
      ...(errorMessage && { errorMessage }),
    });
    void complete(chatRequest(context as PiContext), signal).then((reply) => {
      const content = [
        ...(reply.text ? [{ type: "text", text: reply.text }] : []),
        ...reply.calls.map((call) => ({ type: "toolCall", id: call.id || "call-" + turn, name: call.name, arguments: call.arguments })),
      ];
      const done = message(content.length ? content : [{ type: "text", text: "" }], reply.calls.length ? "toolUse" : "stop");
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
