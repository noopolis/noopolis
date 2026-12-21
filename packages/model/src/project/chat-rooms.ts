// The Moltnet rooms of a run, and the ones an organization's chat shows. A run keeps one room per place (the record of
// what was said aloud there), one per network and one per pair of agents (their phones). The builder names and shows
// them; Moltnet carries the messages.
import { roomSummaries } from "./rooms.ts";
import { commonAreaGroup } from "./routine-places.ts";
import { placeMembers, societyNetworks } from "./networks.ts";
import type { Society, Team } from "./schema.ts";

export const placeRoom = (place: string): string => "place-" + place;
export const networkRoom = (id: string): string => "net-" + id;
/** The private room two agents' phones share. */
export const phoneRoom = (a: string, b: string): string => [a, b].sort().join("--");

/** place: said aloud there; network: posted on it; direct: phone messages between two people; declared: a room set up
 * for the exported organization, which a run in this browser does not write. */
export type ChatRoomKind = "place" | "network" | "direct" | "declared";
export interface ChatRoom { id: string; kind: ChatRoomKind; name: string; members: string[] }

/** One message in a run's room: who wrote it, when (tick and clock) and, for a line said aloud, at which spot. */
export interface ChatMessage { id: number; room: string; agent: string; text: string; tick: number; time?: string | undefined; spot?: string | undefined }

/** The groups inside a group, the group first. */
function groupAndInside(s: Society, team: Team): Team[] {
  const out = [team];
  for (const at of out) {
    if (out.length > 512) break;
    out.push(...s.teams.filter((t) => t.parentId === at.id && !out.includes(t)));
  }
  return out;
}

/** A place room's id with a group's common area folded into the group: what was said there was said at that place. */
export const chatRoomKey = (room: string): string => {
  if (!room.startsWith(placeRoom(""))) return room;
  const group = commonAreaGroup(room.slice(placeRoom("").length));
  return group === null ? room : placeRoom(group);
};

/** The rooms an organization talks in: its places, the networks it reaches and the Moltnet rooms it declares. Direct
 * rooms are not listed up front (a pair for every two members); `directRoom` names one once it has messages. */
export function orgChatRooms(s: Society, teamId: string): ChatRoom[] {
  const team = s.teams.find((t) => t.id === teamId);
  if (!team) return [];
  const inside = groupAndInside(s, team);
  const ids = new Set(inside.map((t) => t.id));
  const everyone = placeMembers(s, team);
  const places = inside.filter((t) => t.groupType !== "Circle" && t.id !== s.rootGroupId)
    .map((t): ChatRoom => ({ id: placeRoom(t.id), kind: "place", name: t.name, members: placeMembers(s, t) }));
  const networks = societyNetworks(s).filter((n) => n.places.some((place) => ids.has(place)))
    .map((n): ChatRoom => ({ id: networkRoom(n.id), kind: "network", name: n.name, members: n.members ?? everyone }));
  const declared = inside.flatMap((t) => roomSummaries(t.networks, t.id))
    .map((r): ChatRoom => ({ id: "declared:" + r.network + "/" + r.room, kind: "declared", name: r.room, members: r.members }));
  return [...places, ...networks, ...declared];
}

/** The direct room two members of `members` share, named after them, or null when the room is not one. */
export function directRoom(s: Society, room: string, members: ReadonlySet<string>): ChatRoom | null {
  const [a = "", b = "", ...rest] = room.split("--");
  if (rest.length || !members.has(a) || !members.has(b) || phoneRoom(a, b) !== room) return null;
  const name = (id: string): string => s.people.find((p) => p.id === id)?.name ?? id;
  return { id: room, kind: "direct", name: name(a) + " and " + name(b), members: [a, b] };
}

/** A room of an organization's chat with how many messages it holds and the last one's tick. */
export interface OrgChatRoom extends ChatRoom { count: number; last: number }

/** An organization's chat over a run's messages: its rooms (direct ones as their members write), each with its count,
 * and the messages any of them holds, oldest first. */
export function orgChat(s: Society, teamId: string, messages: readonly ChatMessage[]): { rooms: OrgChatRoom[]; messages: ChatMessage[] } {
  const team = s.teams.find((t) => t.id === teamId);
  if (!team) return { rooms: [], messages: [] };
  const rooms = new Map(orgChatRooms(s, teamId).map((room): [string, OrgChatRoom] => [room.id, { ...room, count: 0, last: -1 }]));
  const members = new Set(placeMembers(s, team));
  const mine: ChatMessage[] = [];
  for (const message of messages) {
    let room = rooms.get(message.room);
    if (!room) {
      const direct = directRoom(s, message.room, members);
      if (!direct) continue;
      room = { ...direct, count: 0, last: -1 };
      rooms.set(room.id, room);
    }
    room.count += 1;
    room.last = message.tick;
    mine.push(message);
  }
  return { rooms: [...rooms.values()], messages: mine };
}
