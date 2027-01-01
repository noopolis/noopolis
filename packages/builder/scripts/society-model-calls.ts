// Every model call a society run makes (an LLM body's turn, a narrator line, a room line, an inner part's advice),
// recorded once in the run's observer record (society-lines.ts) as a `model` entry: who asked and why, the provider and model,
// what the model was shown, what it answered (text and tool calls), tokens, latency, the tick it was asked on and the
// tick its answer landed on, and any error. Nothing else keeps a call's reply, usage or timing; Daimon's raw training
// captures keep only the request an LLM body's provider was sent. It never joins the world record: inner parts and
// prompts reach only the observer, never the world or another agent.
import { chatRequest, currentWake, type ChatMessage, type PiContext } from "./chat-adapter.ts";
import type { RunModel, StreamFn } from "./society-payload.ts";

export type ModelPurpose = "words" | "body" | "narrator" | "talk" | "council" | "dream" | "deliberation";
/** Why a call was made: an agent's own turn, its narrator, its line in a room, or one inner part of its council. */
export interface ModelCallWho { purpose: ModelPurpose; agent: string; part?: string | undefined }

/** The `model` entry's fields; the observer record adds the minute, time, tick (the tick applied) and kind. */
export interface ModelCallFields {
  call: string;
  agent: string;
  purpose: ModelPurpose;
  part?: string;
  source: RunModel["source"];
  provider: string;
  model: string;
  asked: number;
  round?: number;
  ms: number;
  tokens?: { input: number; output: number; total: number; cacheRead?: number; cacheWrite?: number };
  stop: string;
  error?: string;
  system: string;
  /** The current wake: the last user message and the rounds after it, as chat messages. */
  messages: ChatMessage[];
  /** Earlier messages in the session's history, not shown again on every call. */
  earlier: number;
  tools: string[];
  reply: string;
  calls: { name: string; arguments: unknown }[];
}

interface Usage { input?: number; output?: number; cacheRead?: number; cacheWrite?: number; totalTokens?: number }
interface Finished { content?: unknown; provider?: string; model?: string; usage?: Usage; stopReason?: string; errorMessage?: string }
interface Part { type?: string; text?: string; name?: string; arguments?: unknown }

const isFinished = (value: unknown): value is Finished => !!value && typeof value === "object";
const partsOf = (content: unknown): Part[] => (typeof content === "string" ? [{ type: "text", text: content }] : Array.isArray(content) ? content as Part[] : []);

/** The fields of one finished call. Zero usage means the provider reported none, so no tokens are recorded. */
export function modelCallFields(who: ModelCallWho, run: RunModel, context: PiContext, done: unknown, call: string, asked: number, ms: number): ModelCallFields {
  const finished = isFinished(done) ? done : { stopReason: "error", errorMessage: String(done) };
  const all = chatRequest(context).messages, wake = currentWake(all).filter((message) => message.role !== "system");
  const parts = partsOf(finished.content), usage = finished.usage;
  const input = usage?.input ?? 0, output = usage?.output ?? 0, cacheRead = usage?.cacheRead ?? 0, cacheWrite = usage?.cacheWrite ?? 0;
  return {
    call, agent: who.agent, purpose: who.purpose, ...(who.part && { part: who.part }), source: run.source,
    provider: finished.provider || run.provider, model: finished.model || run.model, asked, ms: Math.round(ms),
    ...(input + output > 0 && { tokens: { input, output, total: usage?.totalTokens || input + output, ...(cacheRead > 0 && { cacheRead }), ...(cacheWrite > 0 && { cacheWrite }) } }),
    stop: finished.stopReason ?? "stop", ...(finished.errorMessage && { error: finished.errorMessage }),
    system: context.systemPrompt ?? "", messages: wake, earlier: Math.max(0, all.length - wake.length - (context.systemPrompt ? 1 : 0)),
    tools: (context.tools ?? []).map((tool) => tool.name),
    reply: parts.map((part) => (part.type === "text" ? part.text ?? "" : "")).join("").trim(),
    calls: parts.filter((part) => part.type === "toolCall").map((part) => ({ name: part.name ?? "", arguments: part.arguments ?? {} })),
  };
}

/** Wraps a run's stream functions so each call lands in the observer record once it finishes, or fails. */
export function modelCalls(log: (kind: string, fields: Record<string, unknown>) => void, tick: () => number, now: () => number = () => performance.now()) {
  let count = 0;
  return (stream: StreamFn, who: ModelCallWho, run: RunModel, bodyRound?: () => number): StreamFn => (model, context, options) => {
    count += 1;
    const call = "model-" + count, asked = tick(), started = now();
    const round = who.purpose === "body" ? bodyRound?.() : undefined;
    const record = (done: unknown): void => {
      if (done && typeof done === "object" && (done as { skipped?: boolean }).skipped) return;
      log("model", { ...modelCallFields(who, run, context as PiContext, done, call, asked, now() - started), ...(round !== undefined && { round }) });
    };
    let out;
    try { out = stream(model, context, options); } catch (error) { record({ stopReason: "error", errorMessage: error instanceof Error ? error.message : String(error) }); throw error; }
    void out.result?.().then(record, (error: unknown) => record({ stopReason: "error", errorMessage: error instanceof Error ? error.message : String(error) }));
    return out;
  };
}
