// Networks in a mind run (@noopolis/model project/networks.ts). Each network is a Moltnet room; an agent holds its
// post and read tools only while it reaches the network, so the tool list is rebuilt before every turn.
import { reachableNetworks, type Item, type NetworkReach, type NetworkSpec } from "@noopolis/model";
import type { Whereabouts } from "./society-bodies.ts";
import type { AgentTool, MoltnetTransport, SocietyModule } from "./society-payload.ts";

export const networkRoom = (id: string): string => "net-" + id;
/** How many posts a read returns, newest last. */
export const READ = 8;

/** One room per network, whose members are everyone who could ever reach it. */
export const networkRooms = (networks: readonly NetworkSpec[], everyone: readonly string[]) =>
  networks.map((n) => ({ id: networkRoom(n.id), name: n.name, members: [...(n.members ?? everyone)], visibility: "private", write_policy: "members" }));

export interface NetworkUse { network: NetworkReach; op: "post" | "read"; text: string }

export interface NetworkToolOptions {
  type: SocietyModule["Type"];
  transport: Pick<MoltnetTransport, "send" | "roomMessages">;
  networks: readonly NetworkSpec[];
  names: ReadonlyMap<string, string>;
  used: (use: NetworkUse) => void;
}

const text = (value: string) => ({ content: [{ type: "text", text: value }], details: {} });
const how = (reach: NetworkReach): string => (reach.how === "item" ? " (on your " + (reach.item ?? "phone") + ")" : "");

/** The networks an agent reaches where it is, and the tools for them: none when it reaches none. */
export function networkTurn(options: NetworkToolOptions, agent: { id: string; items?: readonly Item[] | undefined }, where: Whereabouts): { reach: NetworkReach[]; tools: AgentTool[]; note: string } {
  const reach = reachableNetworks(options.networks, agent, where);
  if (!reach.length) return { reach, tools: [], note: "" };
  const { type, transport } = options;
  const token = { token: agent.id + "-token" };
  const pick = (params: object): NetworkReach => {
    const id = "network" in params && typeof params.network === "string" ? params.network : "";
    const found = reach.find((n) => n.id === id);
    if (!found) throw Error("You cannot reach " + (id || "that network") + " from here.");
    return found;
  };
  const network = type.String({ description: "A network you reach now.", enum: reach.map((n) => n.id) });
  const list = reach.map((n) => n.id + " (" + n.name + how(n) + ")").join(", ");
  const post = {
    name: "network_post", label: "Post",
    description: "Post a short note on a network you reach now: " + list + ". Everyone on it can read it.",
    parameters: type.Object({ network, text: type.String({ description: "The note." }) }),
    async execute(_id: string, params: object) {
      const on = pick(params);
      const said = "text" in params && typeof params.text === "string" ? params.text.trim() : "";
      if (!said) throw Error("Write the note to post.");
      await transport.send({ from: { type: "agent", id: agent.id }, target: { kind: "room", room_id: networkRoom(on.id) }, parts: [{ kind: "text", text: said }] }, token);
      options.used({ network: on, op: "post", text: said });
      return text("Posted on " + on.name + ".");
    },
  };
  const read = {
    name: "network_read", label: "Read",
    description: "Read the latest notes on a network you reach now: " + list + ".",
    parameters: type.Object({ network }),
    async execute(_id: string, params: object) {
      const on = pick(params);
      const page = await transport.roomMessages(networkRoom(on.id), { limit: READ }, token);
      const lines = page.messages.map((m) => (options.names.get(m.from?.id ?? "") ?? "Someone") + ": " + m.parts.map((part) => part.text ?? "").join(""));
      options.used({ network: on, op: "read", text: lines.at(-1) ?? "" });
      return text(lines.length ? lines.join("\n") : "Nothing posted on " + on.name + " yet.");
    },
  };
  const note = " You reach " + reach.map((n) => n.name + how(n)).join(", ") + ": post or read notes there with network_post and network_read.";
  return { reach, tools: [post, read], note };
}
