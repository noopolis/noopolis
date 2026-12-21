// The Moltnet rooms of a mind run (@noopolis/model project/chat-rooms.ts): a private room per pair of agents (their
// phones), one per place (the record of what was said aloud there) and one per network (project/networks.ts), whose
// members are everyone who could ever reach it. Agents write a network with say {on} and read it with read while they
// reach it (society-verbs.ts), so where they stand decides what the same two verbs reach.
import { networkRoom, phoneRoom, placeRoom, type NetworkSpec } from "@noopolis/model";
import type { MoltnetTransport, SocietyModule } from "./society-payload.ts";

export { networkRoom } from "@noopolis/model";

/** The Moltnet network a run's rooms live on. */
export const NETWORK = "local";

interface Room { id: string; name: string; members: string[]; visibility: string; write_policy: string }
const room = (id: string, name: string, members: string[]): Room => ({ id, name, members, visibility: "private", write_policy: "members" });

/** One room per network, whose members are everyone who could ever reach it. */
export const networkRooms = (networks: readonly NetworkSpec[], everyone: readonly string[]): Room[] =>
  networks.map((n) => room(networkRoom(n.id), n.name, [...(n.members ?? everyone)]));

/** A message as it went into a room, for the observer's chat. */
export interface SentMessage { room: string; agent: string; text: string }

const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" ? value as Record<string, unknown> : {});
/** Who wrote a message to which room and what it says, from Moltnet's send body. */
export function sentMessage(body: object): SentMessage | null {
  const from = record(record(body)["from"])["id"], target = record(record(body)["target"])["room_id"], parts = record(body)["parts"];
  const text = Array.isArray(parts) ? parts.map((part) => String(record(part)["text"] ?? "")).join("") : "";
  return typeof from === "string" && typeof target === "string" && text ? { room: target, agent: from, text } : null;
}

/** The run's rooms on the in-browser Moltnet, and a transport that tells `sent` of each message it delivers. */
export function runRooms(mind: Pick<SocietyModule, "memoryTransport">, agents: readonly string[], places: readonly { id: string; name: string }[],
  networks: readonly NetworkSpec[], sent: (message: SentMessage) => void) {
  const everyone = [...agents];
  const rooms = [
    ...agents.flatMap((a, i) => agents.slice(i + 1).map((b) => room(phoneRoom(a, b), phoneRoom(a, b), [a, b]))),
    ...places.map((place) => room(placeRoom(place.id), place.name, everyone)),
  ];
  const nets = networkRooms(networks, everyone);
  const inner = mind.memoryTransport({
    networkId: NETWORK,
    tokens: agents.map((agent) => ({ value: agent + "-token", scopes: ["observe", "write"], agents: [agent] })),
    rooms: [...rooms, ...nets],
  });
  const transport: MoltnetTransport = {
    roomMessages: (id, page, call) => inner.roomMessages(id, page, call),
    async send(body, call) {
      const delivered = await inner.send(body, call);
      const message = sentMessage(body);
      if (message) sent(message);
      return delivered;
    },
  };
  // Phone rooms only: a place room is the transcript of what was said there, and each agent got only its share of it.
  // A place room with two people in the run is not a phone room, though it has two members.
  const phoneRooms = (id: string): Room[] => rooms.filter((r) => r.members.includes(id) && r.members.length === 2 && !r.id.startsWith(placeRoom("")));
  return { transport, nets, phoneRooms };
}
