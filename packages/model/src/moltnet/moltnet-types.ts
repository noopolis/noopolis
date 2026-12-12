// Moltnet as a phone shows it: the one network everything in the world runs on. Its rooms are the groups, its direct
// conversations the one-to-one threads, and a post is a message in a public room with a picture attached. The shapes
// follow Moltnet's wire types (target, from, parts), with the world clock's minute where Moltnet keeps a timestamp.

/** The network's name, as people in the world know it. */
export const MOLTNET = "Moltnet";

/** The public room every post goes to: the society's internet, as a run already names it (`networkRoom("internet")`). */
export const PUBLIC_ROOM = "net-internet";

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

/** A painted picture: a scene of the city at a minute, drawn from blocks of colour, never a photo. */
export type CardScene = "street" | "cafe" | "park" | "water" | "home" | "food" | "sky" | "work" | "meme";
export interface MoltnetCard { scene: CardScene; minute: number; seed: number }

export type MoltnetPart = { kind: "text"; text: string } | { kind: "image"; media_type: "application/vnd.noopolis.card"; data: MoltnetCard };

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

/** Everything one person's phone holds at a moment. */
export interface MoltnetInbox { rooms: MoltnetRoom[]; contacts: MoltnetContact[]; messages: MoltnetMessage[] }

export const textOf = (message: MoltnetMessage): string =>
  message.parts.map((part) => (part.kind === "text" ? part.text : "")).filter(Boolean).join(" ");

export const cardOf = (message: MoltnetMessage): MoltnetCard | undefined =>
  message.parts.find((part): part is Extract<MoltnetPart, { kind: "image" }> => part.kind === "image")?.data;

/** A post: a message in a public room with a picture. */
export const isPost = (message: MoltnetMessage, rooms: readonly MoltnetRoom[]): boolean =>
  !!cardOf(message) && rooms.some((room) => room.id === message.target.id && room.visibility === "public");
