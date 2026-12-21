import { describe, expect, it } from "vitest";
import { networkRoom, phoneRoom, type ChatMessage } from "../project/chat-rooms.ts";
import { teamFields } from "../project/model.ts";
import type { Person, Society } from "../project/schema.ts";
import { phoneInbox, registerMoltnetSource } from "./moltnet-inbox.ts";
import { DAY_PARTS, type DayPart } from "../project/day-parts.ts";
import { openers } from "./moltnet-lines.ts";
import { buildingRoom, familyRoom } from "./moltnet-rooms.ts";
import { PUBLIC_ROOM, textOf } from "./moltnet-types.ts";

const person = (id: string, name: string, teamIds: string[], mind?: Person["mind"]): Person =>
  ({ id, name, role: "", story: "", goal: "", instructions: "", teamIds, tools: [], ...(mind && { mind }) });
const block = (id = "almagro-test"): Society => ({
  id, name: "Block", description: "", projectType: "society",
  relations: [{ id: "r1", from: "mara", to: "julian", type: "Is partnered with", note: "" }],
  teams: [
    { ...teamFields("almagro", "Almagro"), groupType: "Circle" },
    { ...teamFields("flat", "The flat", "almagro"), groupType: "Household" },
    { ...teamFields("flat-2", "Next door", "almagro"), groupType: "Household" },
    { ...teamFields("school", "The school", "almagro"), groupType: "Organization" },
  ],
  people: [person("mara", "Mara", ["flat", "school"]), person("julian", "Julián", ["flat"]), person("rosa", "Rosa", ["flat-2"]),
    person("ada", "Ada", ["school"], { body: "llm" })],
});
const at = (s: Society, id: string, minute: number) => phoneInbox(s, s.people.find((p) => p.id === id)!, minute);

describe("a person's Moltnet", () => {
  it("lists their home, family, building and work groups, their direct conversations and the public room", () => {
    const rooms = at(block(), "mara", 600).rooms.map((room) => [room.kind, room.id, room.topic]);
    expect(rooms).toEqual([
      ["room", networkRoom("household-flat"), "household"], ["room", familyRoom("mara"), "family"],
      ["room", buildingRoom("flat"), "neighbours"], ["room", networkRoom("intranet-school"), "work"],
      ["dm", phoneRoom("mara", "julian"), "partner"],
      ["dm", phoneRoom("mara", "contact:mara:mum"), "family"], ["dm", phoneRoom("mara", "contact:mara:sibling"), "family"],
      ["dm", phoneRoom("mara", "contact:mara:friend"), "friend"], ["room", PUBLIC_ROOM, "public"],
    ]);
  });

  it("answers each opener with one of its own replies", () => {
    const inbox = at(block(), "mara", 1439), topics = new Map(inbox.rooms.map((r) => [r.id, r.topic]));
    const parts = Object.keys(DAY_PARTS) as DayPart[];
    const openedBy = new Map(inbox.messages.filter((m) => m.id.endsWith(":0")).map((m) => [m.id.slice(0, -2), m]));
    const answers = inbox.messages.filter((m) => m.source === "seeded" && /:[1-9]$/.test(m.id));
    expect(answers.length).toBeGreaterThan(3);
    for (const answer of answers) {
      const opener = openedBy.get(answer.id.replace(/:\d$/, ""))!, topic = topics.get(answer.target.id)!;
      const exchange = parts.flatMap((part) => openers(topic, part)).find((e) => e.line === textOf(opener));
      expect(exchange?.replies, textOf(opener)).toContain(textOf(answer));
    }
  });

  it("gives the same threads for the same seed, and others for another seed", () => {
    const text = (s: Society): string[] => at(s, "mara", 1439).messages.map((m) => m.id + " " + m.minute + " " + textOf(m));
    expect(text(block())).toEqual(text(block()));
    expect(text(block())).not.toEqual(text(block("palermo-test")));
  });

  it("shows a message only once the clock reaches it, so the threads grow through the day", () => {
    const s = block(), morning = at(s, "mara", 9 * 60).messages, night = at(s, "mara", 23 * 60 + 59).messages;
    expect(morning.every((m) => m.minute <= 9 * 60)).toBe(true);
    expect(night.length).toBeGreaterThan(morning.length);
    expect(night.slice(0, morning.length)).toEqual(morning);
  });

  it("shares a room's talk between its members", () => {
    const s = block(), room = networkRoom("household-flat");
    const of = (id: string) => at(s, id, 1439).messages.filter((m) => m.target.id === room);
    expect(of("mara").length).toBeGreaterThan(0);
    expect(of("mara")).toEqual(of("julian"));
  });

  it("carries the Agora: painted posts from the square, and the run's public-room posts in it", () => {
    const s = block(), chat: ChatMessage[] = [{ id: 9, room: PUBLIC_ROOM, agent: "ada", text: "Open day at school", tick: 40, time: "09:10" }];
    const inbox = phoneInbox(s, s.people.find((p) => p.id === "mara")!, 1439, chat);
    expect(inbox.agora.filter((p) => p.source === "seeded").length).toBeGreaterThan(0);
    expect(inbox.agora.every((p) => p.card)).toBe(true);
    expect(inbox.agora.find((p) => p.source === "run")).toMatchObject({ author: "ada", text: "Open day at school", minute: 550 });
    expect(inbox.messages.some((m) => m.target.id === PUBLIC_ROOM)).toBe(false);
  });

  it("seeds nothing in an LLM agent's name: its phone holds the run's messages", () => {
    const s = block(), chat: ChatMessage[] = [{ id: 4, room: phoneRoom("ada", "mara"), agent: "ada", text: "Class at nine?", tick: 30, time: "08:30" },
      { id: 5, room: "place-school", agent: "ada", text: "said aloud", tick: 31, time: "08:31" }];
    const ada = phoneInbox(s, s.people.find((p) => p.id === "ada")!, 1439, chat);
    expect(ada.messages.filter((m) => m.source === "seeded")).toEqual([]);
    expect(ada.agora.some((p) => p.author === "ada" && p.source === "seeded")).toBe(false);
    expect(ada.messages.filter((m) => m.source === "run").map(textOf)).toEqual(["Class at nine?"]);
    expect(ada.rooms.some((room) => room.id === phoneRoom("ada", "mara"))).toBe(true);
  });

  it("takes rooms and talk from a registered source through one door", () => {
    const s = block(), off = registerMoltnetSource({ id: "rumor", inbox: ({ person: p }) => p.teamIds.includes("flat") ? {
      rooms: [{ id: buildingRoom("flat"), kind: "room", name: "Rivadavia building", visibility: "private", topic: "neighbours", members: ["mara"] }],
      messages: [{ id: "rumor:1", target: { kind: "room", id: buildingRoom("flat") }, from: { type: "contact", id: "contact:flat:n1" },
        parts: [{ kind: "text", text: "They say the shop closes tomorrow" }], minute: 600, source: "rumor" }],
      posts: [{ id: "rumor:post", square: "almagro", author: "rosa", text: "Queue at the shop", minute: 620, source: "rumor", replies: [] }],
    } : undefined });
    try {
      const inbox = at(s, "mara", 700), building = inbox.rooms.find((room) => room.id === buildingRoom("flat"));
      expect(building?.name).toBe("Rivadavia building");
      expect(inbox.rooms.filter((room) => room.id === buildingRoom("flat"))).toHaveLength(1);
      expect(inbox.messages.map(textOf)).toContain("They say the shop closes tomorrow");
      expect(at(s, "mara", 500).messages.map(textOf)).not.toContain("They say the shop closes tomorrow");
      expect(inbox.agora.map((p) => p.text)).toContain("Queue at the shop");
    } finally { off(); }
    expect(at(s, "mara", 700).messages.map(textOf)).not.toContain("They say the shop closes tomorrow");
  });
});
