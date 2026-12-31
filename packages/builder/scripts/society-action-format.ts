import { channelChoices } from "./society-channels.ts";
import { recapHistory } from "./society-recap-history.ts";
import type { InputWording } from "@noopolis/model";
import { decisionMessages, type ChatMessage, type ChatTool } from "./chat-adapter.ts";
import { decisionPrompt, decisionSchema, decisionTools, readDecision, type DecisionTargets } from "./chat-decision.ts";
import { hash } from "./society-bodies.ts";

export const structuredActionSeed = (seed: string, turn: number) => hash(seed + "/" + turn) & 0x7fffffff;

export interface StructuredActions {
  actor?: string;
  seed: string;
  temperature?: number;
  targets: () => DecisionTargets;
  spoken?: (text: string, evidence: InputWording) => void;
}

/** Retain the distinction between a person's own prior actions and what
 * the world reported back. A fresh attempt inside the current turn still
 * belongs with its correction. Do not promote free text to an action. */
function observedHistory(messages: readonly ChatMessage[]): ChatMessage[] {
  const current = messages.findLastIndex(m => m.role === "user");
  return recapHistory(messages).map((m, i) => {
    if (m.role === "user") return { role: "user", content: (i === current ? "\nCurrent observation\n" : "\nEarlier observation\n") + m.content };
    if (m.role !== "assistant") return m;
    const next = messages[i + 1], first = m.tool_calls?.[0];
    if (i < current && first?.id && m.tool_calls?.length === 1 && !m.content.trim()
      && next?.role === "tool" && next.tool_call_id === first.id) return m;
    const attempts = (m.tool_calls ?? []).map(c => {
      const fields = JSON.parse(c.function.arguments || "{}") as Record<string, unknown>;
      const values = Object.entries(fields).map(([name, value]) => name + "=" + JSON.stringify(value)).join(", ");
      return "You tried " + c.function.name + (values ? " (" + values + ")" : "") + ".";
    });
    return { role: "user", content: [m.content && "Your earlier response: " + JSON.stringify(m.content), ...attempts].filter(Boolean).join("\n") };
  });
}

/** Optional single-action protocol for endpoints that can constrain JSON
 * but struggle to emit tool calls. Leave ordinary chat, memory and
 * deliberation requests untouched. The world still executes each choice. */
export function actionFormat(config: StructuredActions | undefined, tools: ChatTool[], messages: ChatMessage[], turn: number) {
  if (!config || !tools.some(t => t.function.name === "say") || !tools.some(t => t.function.name === "wait")) return;
  const targets = config.targets();
  const actions = decisionTools(tools, targets, true).flatMap(t => channelChoices(t, targets.fields["say.on"], targets.conversation)).filter(a => !a.fields.some(f => !f.optional &&
    ((f.options?.length === 1 && f.options[0] === "none") || (f.by && !Object.keys(f.by.options).length))));
  if (!actions.some(a => a.name === "wait")) throw Error("The structured decision needs a voluntary wait action.");
  // Native use accepts free-form lengths. A constrained choice only has
  // the values on this particular object, some without a duration.
  const listed = actions.map(a => a.name === "use" ? { ...a, description: "Use a listed object and one of its actions." } : a);
  const description = decisionPrompt(listed) + " Fields marked ? are optional. Omit unused fields. You may wait without specifying a duration. For speech omit to for the room or address one person here.";
  const chat = decisionMessages(observedHistory(messages), description);
  const last = chat.at(-1);
  if (last?.role === "user") {
    if (config.actor) last.content += "\nYou are " + config.actor + ".";
    last.content += "\nChoose one action now. Take a concrete step for yourself, talk if you have something to add, or simply wait. Reply in JSON.";
  }
  return {
    request: {
      messages: chat, seed: structuredActionSeed(config.seed, turn), temperature: config.temperature ?? 0.55, max_tokens: 192,
      response_format: { type: "json_schema", json_schema: { name: "world_action", schema: decisionSchema(actions) } },
    },
    // A bad decision is observable as an unresolved turn. Never replace
    // it with a wait, or act on a valid-looking substring of a monologue.
    parse(text: string) {
      const action = readDecision(text, actions, true);
      return action ? { text: "", calls: [{ id: "call-" + turn + "-0", ...action }] } : { text, calls: [] };
    },
  };
}
