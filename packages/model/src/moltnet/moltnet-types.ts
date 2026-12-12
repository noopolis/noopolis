// Moltnet as a phone shows it: the one network everything in the world runs on. Its rooms are the groups, its direct
// conversations the one-to-one threads, and its public room carries the Agora, the public square, into the phone. The
// shapes follow Moltnet's wire types (target, from, parts), with the world clock's minute where Moltnet keeps a timestamp.
import { AGORA, type AgoraCard, type AgoraPost, type SeenPost } from "../agora/agora-types.ts";

/** The network's name, as people in the world know it. */
export const MOLTNET = "Moltnet";

/** The public room that carries the Agora: the society's internet, as a run already names it (`networkRoom("internet")`).
 * A message there is a post in the square. */
export const PUBLIC_ROOM = "net-internet";

/** A network as people in the world name it: the internet carries the Agora, so they call it the Agora. */
export const networkName = (net: { id: string; name: string }): string => (net.id === "internet" ? AGORA : net.name);

/** What a room is for, which decides how it reads and what its seeded talk is about. */
export type RoomTopic = "family" | "household" | "neighbours" | "work" | "partner" | "friend" | "public" | "other";

/** A room (a group) or a direct conversation, with the ids of the people in it. */
export interface MoltnetRoom {
  id: string;
  kind: "room" | "dm";
  name: string;
  visibility: "public" | "private";
  topic: RoomTopic;
  members: string[];
}

/** Someone a phone knows: a person of the society, or a contact who lives outside it (a parent, a friend). */
export interface MoltnetContact { id: string; name: string; outside: boolean }

/** A message's parts: text, or a painted picture (the Agora's card) attached to it. */
export type MoltnetPart = { kind: "text"; text: string } | { kind: "image"; media_type: "application/vnd.noopolis.card"; data: AgoraCard };

/** One message. `minute` is the minute of the day it was sent; a run's message also keeps its tick. */
export interface MoltnetMessage {
  id: string;
  target: { kind: "room" | "dm"; id: string };
  from: { type: "person" | "contact"; id: string };
  parts: MoltnetPart[];
  minute: number;
  tick?: number;
  /** Where it came from: "run" for the in-browser Moltnet, "seeded" for a mechanical person's day, else a source id. */
  source: string;
}

/** Everything one person's phone holds at a moment: rooms and their messages, and the Agora as the phone reaches it. */
export interface MoltnetInbox { rooms: MoltnetRoom[]; contacts: MoltnetContact[]; messages: MoltnetMessage[]; agora: SeenPost[] }

/** What a source adds to phones: rooms, contacts and messages, and posts for the Agora the phones carry. */
export interface MoltnetAddition { rooms?: MoltnetRoom[]; contacts?: MoltnetContact[]; messages?: MoltnetMessage[]; posts?: AgoraPost[] }

export const textOf = (message: MoltnetMessage): string =>
  message.parts.map((part) => (part.kind === "text" ? part.text : "")).filter(Boolean).join(" ");

export const cardOf = (message: MoltnetMessage): AgoraCard | undefined =>
  message.parts.find((part): part is Extract<MoltnetPart, { kind: "image" }> => part.kind === "image")?.data;
