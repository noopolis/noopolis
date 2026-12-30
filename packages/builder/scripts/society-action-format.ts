import { decisionMessages, type ChatMessage, type ChatTool } from "./chat-adapter.ts";
import { decisionPrompt, decisionSchema, decisionTools, readDecision, type DecisionTargets } from "./chat-decision.ts";
import { hash } from "./society-bodies.ts";

export interface StructuredActions { seed: string; targets: () => DecisionTargets }

/** Optional single-action protocol for endpoints that can constrain JSON
 * but struggle to emit tool calls. Leave ordinary chat, memory and
 * deliberation requests untouched. The world still executes each choice. */
export function actionFormat(config: StructuredActions | undefined, tools: ChatTool[], messages: ChatMessage[], turn: number) {
  if (!config || !tools.some(t => t.function.name === "say") || !tools.some(t => t.function.name === "wait")) return;
  const actions = decisionTools(tools, config.targets(), true).filter(a => !a.fields.some(f => !f.optional &&
    ((f.options?.length === 1 && f.options[0] === "none") || (f.by && !Object.keys(f.by.options).length))));
  if (!actions.some(a => a.name === "wait")) throw Error("The structured decision needs a voluntary wait action.");
  const description = decisionPrompt(actions) + " Fields marked ? are optional. Omit unused fields. You may wait without specifying a duration.";
  const chat = decisionMessages(messages, description);
  const last = chat.at(-1);
  if (last?.role === "user") last.content += "\nChoose one action now. Reply with one JSON decision.";
  return {
    request: {
      messages: chat, seed: hash(config.seed + "/" + turn) & 0x7fffffff, temperature: 0.55, max_tokens: 192,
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
