// The day a mechanical person's phone lives through: a few exchanges in each room spread over the day, and a post or
// two with a painted picture. Everything is drawn from the society's id and the room's or author's id, so the same seed
// always gives the same threads, and a room's members all see the same talk. A message shows once the clock passes it.
import { agentBody } from "../project/agent-body.ts";
import { seededDraw } from "../project/clothing.ts";
import type { Person, Society } from "../project/schema.ts";
import { CAPTIONS, DAY_PARTS, openers, type DayPart } from "./moltnet-lines.ts";
import { PUBLIC_ROOM, type CardScene, type MoltnetCard, type MoltnetMessage, type MoltnetRoom, type RoomTopic } from "./moltnet-types.ts";

// How many exchanges a room holds in a day, by what it is for.
const EXCHANGES: Readonly<Record<RoomTopic, number>> = { household: 3, family: 3, neighbours: 2, work: 3, partner: 3, friend: 2, public: 0, other: 1 };
const PARTS: readonly DayPart[] = ["morning", "midday", "afternoon", "evening"];
// What a picture may show in each part of the day.
const SCENES: Readonly<Record<DayPart, readonly CardScene[]>> = {
  morning: ["cafe", "home", "street"], midday: ["food", "park", "work"], afternoon: ["street", "park", "water"], evening: ["sky", "water", "food"],
};
const MEME = /funny|Look at this|meme/u;

const draw = (s: Society, key: string): number => seededDraw(s.id, key);
const choose = <T>(list: readonly T[], at: number): T => list[Math.min(list.length - 1, Math.floor(at * list.length))]!;
const within = ([from, to]: readonly [number, number], at: number): number => Math.round(from + (to - from) * at);

/** Whether the society's run writes this person's messages itself (an LLM agent), so nothing is seeded for them. */
export const writesOwnMessages = (s: Society, person: Pick<Person, "mind">): boolean => agentBody(s, person) === "llm";

const speaks = (s: Society, id: string): boolean => {
  if (id.startsWith("contact:")) return true;
  const person = s.people.find((p) => p.id === id);
  return !!person && !writesOwnMessages(s, person);
};

const text = (value: string): MoltnetMessage["parts"][number] => ({ kind: "text", text: value });
export const cardPart = (card: MoltnetCard): MoltnetMessage["parts"][number] => ({ kind: "image", media_type: "application/vnd.noopolis.card", data: card });
const cardSeed = (s: Society, key: string): number => Math.floor(draw(s, key) * 1e9);

/** The exchanges seeded in one room over a day, oldest first. */
function roomDay(s: Society, room: MoltnetRoom): MoltnetMessage[] {
  const voices = room.members.filter((id) => speaks(s, id));
  if (!voices.length || room.topic === "public") return [];
  const out: MoltnetMessage[] = [], count = EXCHANGES[room.topic], shift = Math.floor(draw(s, room.id + "/shift") * PARTS.length);
  const target = { kind: room.kind, id: room.id };
  for (let k = 0; k < count; k++) {
    const part = PARTS[(shift + k) % PARTS.length]!, key = `${room.id}/${k}`;
    if (room.topic === "work" && part === "evening") continue;
    const opener = choose(voices, draw(s, key + "/who")), opening = choose(openers(room.topic, part), draw(s, key + "/line")), line = opening.line;
    let minute = within(DAY_PARTS[part], draw(s, key + "/at"));
    const card: MoltnetCard | undefined = MEME.test(line) ? { scene: "meme", minute, seed: cardSeed(s, key + "/card") } : undefined;
    out.push({ id: `seed:${key}:0`, target, from: { type: opener.startsWith("contact:") ? "contact" : "person", id: opener },
      parts: card ? [text(line), cardPart(card)] : [text(line)], minute, source: "seeded" });
    const others = voices.filter((id) => id !== opener), answers = others.length ? 1 + Math.floor(draw(s, key + "/n") * Math.min(2, others.length)) : 0;
    // Each answer takes the next reply to the opener, so two people never send the same one.
    const first = Math.floor(draw(s, key + "/reply") * opening.replies.length);
    for (let j = 1; j <= answers; j++) {
      const who = choose(others, draw(s, `${key}/${j}/who`));
      minute += 1 + Math.floor(draw(s, `${key}/${j}/gap`) * 6);
      out.push({ id: `seed:${key}:${j}`, target, from: { type: who.startsWith("contact:") ? "contact" : "person", id: who },
        parts: [text(opening.replies[(first + j) % opening.replies.length] ?? "Ok")], minute, source: "seeded" });
    }
  }
  return out.sort((a, b) => a.minute - b.minute);
}

/** The posts one mechanical person makes in a day: one or two pictures of where their day takes them. */
function postsOf(s: Society, author: Person): MoltnetMessage[] {
  if (writesOwnMessages(s, author)) return [];
  const key = "post/" + author.id, count = 1 + Math.floor(draw(s, key + "/n") * 2), first = Math.floor(draw(s, key + "/part") * PARTS.length);
  return Array.from({ length: count }, (_, k): MoltnetMessage => {
    const part = PARTS[(first + k * 2) % PARTS.length]!, scene = choose(SCENES[part], draw(s, `${key}/${k}/scene`));
    const minute = within(DAY_PARTS[part], draw(s, `${key}/${k}/at`)), card = { scene, minute, seed: cardSeed(s, `${key}/${k}/card`) };
    return { id: `seed:${key}:${k}`, target: { kind: "room", id: PUBLIC_ROOM }, from: { type: "person", id: author.id },
      parts: [cardPart(card), text(choose(CAPTIONS[scene], draw(s, `${key}/${k}/caption`)))], minute, source: "seeded" };
  }).sort((a, b) => a.minute - b.minute);
}

// Seeded days are pure in the society, so each is worked out once per society object.
const rooms = new WeakMap<Society, Map<string, MoltnetMessage[]>>(), posts = new WeakMap<Society, Map<string, MoltnetMessage[]>>();
const kept = <K extends object>(cache: WeakMap<K, Map<string, MoltnetMessage[]>>, owner: K, id: string, make: () => MoltnetMessage[]): MoltnetMessage[] => {
  let byId = cache.get(owner);
  if (!byId) cache.set(owner, byId = new Map());
  return byId.get(id) ?? byId.set(id, make()).get(id)!;
};

/** A room's seeded day, every message, the same for everyone in the room. */
export const seededRoom = (s: Society, room: MoltnetRoom): readonly MoltnetMessage[] => kept(rooms, s, room.id, () => roomDay(s, room));
/** A person's seeded posts for the day. */
export const seededPosts = (s: Society, author: Person): readonly MoltnetMessage[] => kept(posts, s, author.id, () => postsOf(s, author));
