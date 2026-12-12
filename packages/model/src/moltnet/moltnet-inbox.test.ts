import { describe, expect, it } from "vitest";
import { networkRoom, phoneRoom, type ChatMessage } from "../project/chat-rooms.ts";
import { teamFields } from "../project/model.ts";
import type { Person, Society } from "../project/schema.ts";
import { phoneInbox, registerMoltnetSource, runMessages } from "./moltnet-inbox.ts";
import { DAY_PARTS, openers, type DayPart } from "./moltnet-lines.ts";
import { buildingRoom, familyRoom } from "./moltnet-rooms.ts";
import { cardOf, isPost, PUBLIC_ROOM, textOf } from "./moltnet-types.ts";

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
    const answers = inbox.messages.filter((m) => m.source === "seeded" && !isPost(m, inbox.rooms) && /:[1-9]$/.test(m.id));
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

  it("feeds posts with a painted picture from the people one shares a room with", () => {
    const s = block(), inbox = at(s, "mara", 1439), posts = inbox.messages.filter((m) => isPost(m, inbox.rooms));
    expect(posts.length).toBeGreaterThan(0);
    expect(posts.every((m) => cardOf(m) && ["mara", "julian", "rosa"].includes(m.from.id))).toBe(true);
  });

  it("seeds nothing in an LLM agent's name: its phone holds the run's messages", () => {
    const s = block(), chat: ChatMessage[] = [{ id: 4, room: phoneRoom("ada", "mara"), agent: "ada", text: "Class at nine?", tick: 30, time: "08:30" },
      { id: 5, room: "place-school", agent: "ada", text: "said aloud", tick: 31, time: "08:31" }];
    const ada = phoneInbox(s, s.people.find((p) => p.id === "ada")!, 1439, runMessages(chat));
    expect(ada.messages.filter((m) => m.source === "seeded" && !isPost(m, ada.rooms))).toEqual([]);
    expect(ada.messages.some((m) => m.from.id === "ada" && m.source === "seeded")).toBe(false);
    expect(ada.messages.filter((m) => m.source === "run").map(textOf)).toEqual(["Class at nine?"]);
    expect(ada.rooms.some((room) => room.id === phoneRoom("ada", "mara"))).toBe(true);
  });

  it("takes rooms and talk from a registered source through one door", () => {
    const s = block(), off = registerMoltnetSource({ id: "rumor", inbox: ({ person: p }) => p.teamIds.includes("flat") ? {
      rooms: [{ id: buildingRoom("flat"), kind: "room", name: "Rivadavia building", visibility: "private", topic: "neighbours", members: ["mara"] }],
      messages: [{ id: "rumor:1", target: { kind: "room", id: buildingRoom("flat") }, from: { type: "contact", id: "contact:flat:n1" },
        parts: [{ kind: "text", text: "They say the shop closes tomorrow" }], minute: 600, source: "rumor" }],
    } : undefined });
    try {
      const inbox = at(s, "mara", 700), building = inbox.rooms.find((room) => room.id === buildingRoom("flat"));
      expect(building?.name).toBe("Rivadavia building");
      expect(inbox.rooms.filter((room) => room.id === buildingRoom("flat"))).toHaveLength(1);
      expect(inbox.messages.map(textOf)).toContain("They say the shop closes tomorrow");
      expect(at(s, "mara", 500).messages.map(textOf)).not.toContain("They say the shop closes tomorrow");
    } finally { off(); }
    expect(at(s, "mara", 700).messages.map(textOf)).not.toContain("They say the shop closes tomorrow");
  });
});
