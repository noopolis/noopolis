// The fake model a test runs on. A body's first wake talks, notes it and walks to the market; later wakes stay.
// While it reaches a network, a wake starts there (the first agent posts a note once, the others read) and it stays.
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

/** The network ids a turn's network_post tool offers. */
function offered(tools: readonly { name: string; parameters?: unknown }[] | undefined): string[] {
  const schema = tools?.find((tool) => tool.name === "network_post")?.parameters;
  const network = schema && typeof schema === "object" && "properties" in schema && schema.properties && typeof schema.properties === "object"
    && "network" in schema.properties ? schema.properties.network : undefined;
  const ids = network && typeof network === "object" && "enum" in network ? network.enum : undefined;
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
}

export function fakeStream(mind: SocietyModule, spec: AgentMindSpec | null, agents: readonly AgentMindSpec[], places: readonly MindPlace[]): StreamFn {
  let turn = 0;
  let posted = false;
  const peer = spec ? agents.find((agent) => agent.id !== spec.id) ?? null : null;
  const market = places.find((place) => /market/i.test(place.name)) ?? places.find((place) => place.kind === "shop");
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
    const [network] = offered(context.tools);
    if (spec && network && context.messages?.at(-1)?.role === "user") {
      const first = agents[0]?.id === spec.id;
      if (!first) return reply([{ type: "toolCall", id: "network-read-" + turn, name: "network_read", arguments: { network } }]);
      if (!posted) {
        posted = true;
        return reply([{ type: "toolCall", id: "network-post-" + turn, name: "network_post", arguments: { network, text: "We are out of milk. Can someone pick some up?" } }]);
      }
    }
    turn += 1;
    const call = (name: string, args: object) => [{ type: "toolCall", id: name + "-" + turn, name, arguments: args }];
    let content: unknown[];
    if (!spec) content = [{ type: "text", text: narratorLine(lastUserText(context)) }];
    else if (turn === 1 && peer) content = call("moltnet_send", { network: NETWORK, target: "room:" + roomOf(spec.id, peer.id), text: "Hi " + firstName(peer.name) + ", meet me at " + (market?.name ?? "the market") + "?" });
    else if (turn === 2 && peer) content = call("memory_register", registerArgs("Asked " + peer.name + " to meet at " + (market?.name ?? "the market") + "."));
    else if (turn === 3 && market && !network) content = call("world_go", { place: market.id });
    else content = [{ type: "text", text: turn === 4 ? "Off to " + (market?.name ?? "the market") + "." : "Staying here for now." }];
    return reply(content);
  };
}
