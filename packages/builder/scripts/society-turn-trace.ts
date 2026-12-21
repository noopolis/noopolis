// What an LLM body's model was given for the step in which it said a line, and what it answered, so every line said
// aloud opens its recorded model input (See prompt), not only room talk and narration.
import { chatRequest, currentWake, type ChatMessage, type PiContext } from "./chat-adapter.ts";

const shown = (message: ChatMessage): string => {
  if (message.role === "assistant") {
    const calls = (message.tool_calls ?? []).map((call) => call.function.name + " " + call.function.arguments);
    return "Assistant: " + [message.content, ...calls].filter(Boolean).join("\n");
  }
  return (message.role === "tool" ? "Result: " : message.role === "user" ? "User: " : "") + message.content;
};

/** The system prompt and the current wake (the last user message and the rounds after it) of a model context. */
export function turnSeen(context: PiContext | undefined): { system: string; prompt: string } {
  if (!context) return { system: "", prompt: "" };
  const wake = currentWake(chatRequest(context).messages).filter((message) => message.role !== "system");
  return { system: context.systemPrompt ?? "", prompt: wake.map(shown).join("\n\n") };
}

interface ReplyPart { type?: string; text?: string; name?: string; arguments?: unknown }

/** A finished assistant message as text: what it wrote and each tool it called with its arguments. */
export function replyText(content: unknown): string {
  const parts: ReplyPart[] = typeof content === "string" ? [{ type: "text", text: content }] : Array.isArray(content) ? content as ReplyPart[] : [];
  return parts.map((part) => (part.type === "text" ? part.text ?? "" : part.type === "toolCall" ? (part.name ?? "") + " " + JSON.stringify(part.arguments ?? {}) : ""))
    .filter(Boolean).join("\n");
}
