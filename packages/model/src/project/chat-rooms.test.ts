import { describe, expect, it } from "vitest";
import { chatRoomKey, networkRoom, orgChat, orgChatRooms, phoneRoom, placeRoom, type ChatMessage } from "./chat-rooms.ts";
import { teamFields } from "./model.ts";
import type { Person, Society } from "./schema.ts";

const person = (id: string, name: string, teamIds: string[]): Person =>
  ({ id, name, role: "", story: "", goal: "", instructions: "", teamIds, tools: [] });
const newsroom = (): Society => ({
  id: "press", name: "Press", description: "", relations: [],
  teams: [
    { ...teamFields("city", "City"), groupType: "Circle" },
    { ...teamFields("paper", "The Paper", "city"), groupType: "Organization",
      bundles: [{ bundle: "network-access", params: { networks: ["intranet"] } }],
      networks: [{ id: "paper-net", provider: "moltnet", rooms: [{ id: "conference", members: ["ada", "bo"] }] }] },
    { ...teamFields("desk", "Editors' desk", "paper"), groupType: "Team" },
    { ...teamFields("cafe", "Corner café", "city"), groupType: "Organization" },
  ],
  people: [person("ada", "Ada Lane", ["desk"]), person("bo", "Bo Ring", ["paper"]), person("cy", "Cy Moss", ["cafe"])],
});

let next = 1;
const said = (room: string, agent: string, tick: number): ChatMessage => ({ id: next++, room, agent, text: agent + " at " + tick, tick });

describe("an organization's chat", () => {
  it("lists the places inside it, the networks it reaches and the Moltnet rooms it declares", () => {
    const rooms = orgChatRooms(newsroom(), "paper").map((room) => [room.kind, room.id, room.name]);
    expect(rooms).toEqual([
      ["place", placeRoom("paper"), "The Paper"],
      ["place", placeRoom("desk"), "Editors' desk"],
      ["network", networkRoom("intranet-paper"), "The Paper intranet"],
      ["declared", "declared:paper-net/conference", "conference"],
    ]);
  });

  it("keeps the lines said at its places, its network posts and its members' direct messages, nobody else's", () => {
    const s = newsroom();
    const messages = [
      said(placeRoom("paper"), "ada", 1),
      said(placeRoom("cafe"), "cy", 2),
      said(networkRoom("intranet-paper"), "bo", 3),
      said(phoneRoom("bo", "ada"), "bo", 4),
      said(phoneRoom("ada", "cy"), "cy", 5),
      said(placeRoom("desk"), "ada", 6),
    ];
    const chat = orgChat(s, "paper", messages);
    expect(chat.messages.map((m) => m.tick)).toEqual([1, 3, 4, 6]);
    const counts = Object.fromEntries(chat.rooms.map((room) => [room.name, room.count]));
    expect(counts).toEqual({ "The Paper": 1, "Editors' desk": 1, "The Paper intranet": 1, conference: 0, "Ada Lane and Bo Ring": 1 });
  });

  it("files what was said in a group's common room under the group's own place", () => {
    expect(chatRoomKey(placeRoom("paper/common"))).toBe(placeRoom("paper"));
    expect(chatRoomKey(placeRoom("desk"))).toBe(placeRoom("desk"));
    expect(chatRoomKey(phoneRoom("a", "b"))).toBe("a--b");
  });
});
