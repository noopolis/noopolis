// The fake model a test runs on. A body's first wake talks aloud, notes it and walks to the market; later wakes stay.
// While its wake says it reaches a network, a wake starts there (the first agent posts a note once, the others read).
// A body whose profile instructions hold a "Script:" plays it instead, one verb per wake: steps are
// `verb {json}` joined by " | ", and a step the world refuses ("Nobody is close enough...") is tried again next wake.
// A hand that took something uses it in the same wake. A shout that nobody could hear is called once more.
// The narrator reads the time, place and action it was given and says them back in one line.
import type { AgentMindSpec, MindPlace } from "./society-bodies.ts";
import { registerArgs } from "./society-memory.ts";
import { lastUserText, type SocietyModule, type StreamFn } from "./society-payload.ts";

const firstName = (name: string): string => name.split(" ")[0] ?? name;
const field = (text: string, name: string): string => new RegExp("^" + name + ": (.*)$", "m").exec(text)?.[1] ?? "";

/** One line from the narrator prompt's own fields, so it always matches the world it was shown. */
export function narratorLine(prompt: string): string {
  const who = field(prompt, "Who").split(",")[0] ?? "";
  const did = field(prompt, "Did");
  const action = did.startsWith(who + " ") ? did.slice(who.length + 1) : did;
  const from = field(prompt, "At");
  const going = action.startsWith("walks to ") && from ? action.replace("walks to ", "walks from " + from + " to ") : action;
  return "At " + field(prompt, "Time") + " " + firstName(who) + " " + going + ".";
}

const LINES = ["Morning, the kettle is on", "Mate please, the yerba is fresh", "Class at nine, keep the music down", "Fine, I will fix the mixer quietly",
  "Lunch at one then, milanesas", "Deal, and we clap at nine tonight", "Nico called again, by the way", "Then tell me what he wanted"];
/** An inner part's advice, a council's FOLLOW/SAY decision, or a direct room-talk line: picks the next of LINES. */
export function councilLine(prompt: string): string | undefined {
  const parts = /\n\nYour inner voices:\n(\w+)/.exec(prompt);
  const heardCount = /What was said so far:\n([\s\S]*?)(?:\n\n|\n[^:\n]+:$)/.exec(prompt)?.[1]?.split("\n").filter(Boolean).length ?? 0;
  if (parts && /\n\nFOLLOW:/.test(prompt)) return "FOLLOW: " + parts[1] + "\nSAY: " + LINES[heardCount % LINES.length];
  if (/\n\nNow advise /.test(prompt) && /\n\n\w+:$/.test(prompt)) return "Keep it kind.";
  if (!/^Time: /m.test(prompt) && /\n[^\n:]+:$/.test(prompt)) return LINES[heardCount % LINES.length];
  return /\n\n\w+:$/.test(prompt) && !/^Time: /m.test(prompt) ? "Keep it kind." : undefined;
}

/** The first network a wake's Reach line names, if any. */
export function reached(wake: string): string | undefined {
  const line = /^Reach: (.*)$/m.exec(wake)?.[1] ?? "none";
  return line === "none" ? undefined : line.split(",")[0]?.replace(/\.$/, "").replace(/\s*\(.*\)$/, "").trim();
}

// The JSON object `text` starts with, ignoring what follows it.
function leadingObject(text: string): string {
  let depth = 0, quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === "\\") i++; else if (c === '"') quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return text.slice(0, i + 1);
  }
  return text;
}

/** The steps of a "Script:" in an agent's brief. The brief goes on after the script, on the same line too. */
export function scriptSteps(brief: string | undefined): { name: string; arguments: Record<string, unknown> }[] {
  const script = /Script:[ \t]*([\s\S]*?)(?:\r?\n[ \t]*\r?\n|$)/u.exec(brief ?? "")?.[1] ?? "";
  const steps: { name: string; arguments: Record<string, unknown> }[] = [];
  for (let rest = script.trim(); /^[a-z_]+(\s+\{|\s*(\||$))/.test(rest);) {
    const name = /^[a-z_]+/.exec(rest)![0], after = rest.slice(name.length).trimStart();
    const json = after.startsWith("{") ? leadingObject(after) : "";
    const args: unknown = json ? JSON.parse(json) : {};
    steps.push({ name, arguments: args && typeof args === "object" ? args as Record<string, unknown> : {} });
    const tail = after.slice(json.length).trimStart();
    if (!tail.startsWith("|")) break;
    rest = tail.slice(1).trimStart();
  }
  return steps;
}

/** A verb's answer that means it did not happen, so a script tries the step again. */
const REFUSED = /^(Nobody|Nothing|You do not|You need|Go to the|Only staff|There is no|No place|You are on the move|.* no longer holds|.* is not close enough)/;

const UNHEARD = /^Said aloud\. Nobody/;

const lastToolText = (context: { messages?: { role: string; content: unknown }[] }): string | null => {
  const last = context.messages?.at(-1);
  if (last?.role !== "toolResult") return null;
  return Array.isArray(last.content) ? last.content.map((part: { text?: string }) => part.text ?? "").join("") : String(last.content ?? "");
};

export function fakeStream(mind: SocietyModule, spec: AgentMindSpec | null, agents: readonly AgentMindSpec[], places: readonly MindPlace[]): StreamFn {
  let turn = 0;
  let posted = false;
  const peer = spec ? agents.find((agent) => agent.id !== spec.id) ?? null : null;
  const market = places.find((place) => /market/i.test(place.name)) ?? places.find((place) => place.kind === "shop");
  const steps = scriptSteps(spec?.brief);
  let step = 0, unheard = -1;
  return (model, context, options) => {
    // Like a provider, it shows Pi the request it answers, so Daimon's raw training capture records it.
    const seams = (options ?? {}) as { onPayload?: (payload: unknown, model: unknown) => unknown; onResponse?: (response: unknown, model: unknown) => unknown };
    const stream = mind.createAssistantMessageEventStream();
    const reply = (content: unknown[]): typeof stream => {
      const message = mind.fauxAssistantMessage(content);
      void Promise.resolve(seams.onPayload?.({ model: "faux-1", messages: context.messages ?? [] }, model))
        .then(() => seams.onResponse?.({ status: 200, headers: {} }, model))
        .then(() => { stream.push({ type: "done", reason: "stop", message }); stream.end(message); });
      return stream;
    };
    if (spec && steps.length) {
      const result = lastToolText(context);
      if (result !== null) {
        const missed = UNHEARD.test(result) && steps[step]?.arguments["volume"] === "shout";
        const again = REFUSED.test(result) || missed && unheard !== step;
        if (missed) unheard = step;
        if (!again) step += 1;
        if (again || steps[step - 1]?.name !== "take" || steps[step]?.name !== "use") return reply([{ type: "text", text: again ? "Not yet." : "Done." }]);
      }
      const next = steps[step];
      return reply(next ? [{ type: "toolCall", id: next.name + "-" + step + "-" + (turn += 1), name: next.name, arguments: next.arguments }] : [{ type: "text", text: "Staying here for now." }]);
    }
    const network = spec ? reached(lastUserText(context)) : undefined;
    if (spec && network && context.messages?.at(-1)?.role === "user") {
      const first = agents[0]?.id === spec.id;
      if (!first) return reply([{ type: "toolCall", id: "read-" + turn, name: "read", arguments: { from: network } }]);
      if (!posted) {
        posted = true;
        return reply([{ type: "toolCall", id: "say-" + turn, name: "say", arguments: { on: network, text: "We are out of milk. Can someone pick some up?" } }]);
      }
    }
    turn += 1;
    const call = (name: string, args: object) => [{ type: "toolCall", id: name + "-" + turn, name, arguments: args }];
    let content: unknown[];
    if (!spec) content = [{ type: "text", text: councilLine(lastUserText(context)) ?? narratorLine(lastUserText(context)) }];
    else if (turn === 1 && peer) content = call("say", { to: "@" + firstName(peer.name).toLowerCase(), text: "Hi " + firstName(peer.name) + ", meet me at " + (market?.name ?? "the market") + "?" });
    else if (turn === 2 && peer) content = call("memory_register", registerArgs("Asked " + peer.name + " to meet at " + (market?.name ?? "the market") + "."));
    else if (turn === 3 && market && !network) content = call("go", { to: market.name });
    else content = [{ type: "text", text: turn === 4 ? "Off to " + (market?.name ?? "the market") + "." : "Staying here for now." }];
    return reply(content);
  };
}
