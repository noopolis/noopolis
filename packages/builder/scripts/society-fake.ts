// The fake model a test runs on. A body's first wake talks, notes it and walks to the market; later wakes stay.
// The narrator reads the time, place and action it was given and says them back in one line.
import type { AgentMindSpec, MindPlace } from "./society-bodies.ts";
import { registerArgs } from "./society-memory.ts";
import { lastUserText, type SocietyModule, type StreamFn } from "./society-payload.ts";

export const NETWORK = "local";
export const roomOf = (a: string, b: string): string => [a, b].sort().join("--");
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

export function fakeStream(mind: SocietyModule, spec: AgentMindSpec | null, agents: readonly AgentMindSpec[], places: readonly MindPlace[]): StreamFn {
  let turn = 0;
  const peer = spec ? agents.find((agent) => agent.id !== spec.id) ?? null : null;
  const market = places.find((place) => /market/i.test(place.name)) ?? places.find((place) => place.kind === "shop");
  return (_model, context) => {
    turn += 1;
    const stream = mind.createAssistantMessageEventStream();
    const call = (name: string, args: object) => [{ type: "toolCall", id: name + "-" + turn, name, arguments: args }];
    let content: unknown[];
    if (!spec) content = [{ type: "text", text: narratorLine(lastUserText(context)) }];
    else if (turn === 1 && peer) content = call("moltnet_send", { network: NETWORK, target: "room:" + roomOf(spec.id, peer.id), text: "Hi " + firstName(peer.name) + ", meet me at " + (market?.name ?? "the market") + "?" });
    else if (turn === 2 && peer) content = call("memory_register", registerArgs("Asked " + peer.name + " to meet at " + (market?.name ?? "the market") + "."));
    else if (turn === 3 && market) content = call("world_go", { place: market.id });
    else content = [{ type: "text", text: turn === 4 ? "Off to " + (market?.name ?? "the market") + "." : "Staying here for now." }];
    const message = mind.fauxAssistantMessage(content);
    queueMicrotask(() => { stream.push({ type: "done", reason: "stop", message }); stream.end(message); });
    return stream;
  };
}
