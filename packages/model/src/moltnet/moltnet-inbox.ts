// One person's phone at a minute: the rooms on their Moltnet and every message in them the clock has reached. Three
// kinds of talk fill it through one door: a mechanical person's seeded day, whatever a registered source adds (a
// crowd's remembered lives, an experiment's rumor in a building room) and a run's real messages from the in-browser
// Moltnet, which an LLM agent's phone shows alone.
import { phoneRoom, type ChatMessage } from "../project/chat-rooms.ts";
import type { Person, Society } from "../project/schema.ts";
import { followed, moltnetRooms } from "./moltnet-rooms.ts";
import { cardPart, seededPosts, seededRoom, writesOwnMessages } from "./moltnet-seeded.ts";
import { PUBLIC_ROOM, type CardScene, type MoltnetInbox, type MoltnetMessage, type MoltnetRoom } from "./moltnet-types.ts";

/** What a source is asked: whose phone, in which society, at which minute of the day. */
export interface PhoneMoment { society: Society; person: Person; minute: number }

/** Adds to phones. Rooms with an id the phone already has merge into it (the source's name wins); messages land in
 * the room their target names, and show once the clock reaches their minute. */
export interface MoltnetSource { id: string; inbox(moment: PhoneMoment): Partial<MoltnetInbox> | undefined }

const sources = new Map<string, MoltnetSource>();

/** Plugs a source into every phone; returns how to take it out again. */
export function registerMoltnetSource(source: MoltnetSource): () => void {
  sources.set(source.id, source);
  return () => { if (sources.get(source.id) === source) sources.delete(source.id); };
}

const minuteOf = (time: string | undefined): number => {
  const [h = 0, m = 0] = (time ?? "").split(":").map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : 0;
};
const POST_SCENES: readonly CardScene[] = ["street", "cafe", "park", "water", "sky", "food"];

/** A run's messages as Moltnet messages: those on a network or between two phones, not lines said aloud at a place. A
 * post on the public room gets a picture painted from the moment it was sent. */
export function runMessages(chat: readonly ChatMessage[]): MoltnetMessage[] {
  return chat.flatMap((message): MoltnetMessage[] => {
    const dm = message.room.includes("--"), network = message.room.startsWith("net-");
    if (!dm && !network) return [];
    const minute = minuteOf(message.time);
    const post = message.room === PUBLIC_ROOM && { scene: POST_SCENES[message.id % POST_SCENES.length]!, minute, seed: message.id * 7919 };
    return [{ id: "run:" + message.id, target: { kind: dm ? "dm" : "room", id: message.room }, from: { type: "person", id: message.agent },
      parts: [...(post ? [cardPart(post)] : []), { kind: "text", text: message.text }], minute, tick: message.tick, source: "run" }];
  });
}

const mergeRooms = (into: MoltnetRoom[], more: readonly MoltnetRoom[]): void => {
  for (const room of more) {
    const at = into.findIndex((r) => r.id === room.id);
    if (at < 0) into.splice(into.length - 1, 0, room);
    else into[at] = { ...into[at]!, ...room, members: [...new Set([...into[at]!.members, ...room.members])] };
  }
};

/** The person's phone at `minute`: rooms, contacts and every message they can read, oldest first. `run` holds the
 * run's messages up to the moment shown (already cut at the replay's tick). */
export function phoneInbox(s: Society, person: Person, minute: number, run: readonly MoltnetMessage[] = []): MoltnetInbox {
  const { rooms, contacts } = moltnetRooms(s, person), moment: PhoneMoment = { society: s, person, minute };
  const added = [...sources.values()].map((source) => source.inbox(moment)).filter((part) => !!part);
  for (const part of added) {
    mergeRooms(rooms, part.rooms ?? []);
    for (const contact of part.contacts ?? []) if (!contacts.some((c) => c.id === contact.id)) contacts.push(contact);
  }
  const own = new Set(rooms.map((room) => room.id)), seeded = !writesOwnMessages(s, person);
  const authors = new Set([person.id, ...followed(s, rooms, person.id)]);
  const posts = s.people.filter((p) => authors.has(p.id)).flatMap((p) => seededPosts(s, p));
  const messages = [
    ...(seeded ? rooms.flatMap((room) => seededRoom(s, room)) : []), ...posts,
    ...added.flatMap((part) => part.messages ?? []),
  ].filter((message) => message.minute <= minute && own.has(message.target.id));
  for (const message of run) {
    if (!own.has(message.target.id)) {
      const [a = "", b = ""] = message.target.id.split("--");
      if (message.target.kind !== "dm" || (a !== person.id && b !== person.id) || phoneRoom(a, b) !== message.target.id) continue;
      const other = a === person.id ? b : a;
      mergeRooms(rooms, [{ id: message.target.id, kind: "dm", name: s.people.find((p) => p.id === other)?.name ?? other,
        visibility: "private", topic: "friend", members: [a, b] }]);
      own.add(message.target.id);
    }
    messages.push(message);
  }
  return { rooms, contacts, messages: messages.sort((x, y) => x.minute - y.minute || (x.tick ?? 0) - (y.tick ?? 0)) };
}
