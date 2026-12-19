import { describe, expect, it } from "vitest";
import { teamFields } from "../project/model.ts";
import type { Person, Society } from "../project/schema.ts";
import { phoneInbox } from "./moltnet-inbox.ts";
import { textOf } from "./moltnet-types.ts";

const resident = (id: string, name: string, teamIds: string[], trips?: Person["trips"]): Person => ({
  id, name, role: "", story: "", goal: "", instructions: "", teamIds, tools: [], ...(trips && { trips }),
});

function neighbourhood(): Society {
  return {
    id: "almagro-dia-chat",
    name: "Almagro block",
    description: "",
    projectType: "society",
    teams: [
      { ...teamFields("almagro", "Almagro"), groupType: "Circle" },
      { ...teamFields("home-mara", "Mara's flat", "almagro"), groupType: "Household" },
      { ...teamFields("home-vega", "Vega family", "almagro"), groupType: "Household" },
      { ...teamFields("home-rosa", "Rosa's flat", "almagro"), groupType: "Household" },
      { ...teamFields("home-tomas", "Tomas's flat", "almagro"), groupType: "Household" },
      { ...teamFields("home-sosa", "Sosa family", "almagro"), groupType: "Household" },
      { ...teamFields("home-nico", "Nico's flat", "almagro"), groupType: "Household" },
      { ...teamFields("dia-market", "Día supermarket", "almagro"), groupType: "Organization", buildingUse: "market" },
    ],
    people: [
      resident("mara", "Mara", ["home-mara"]),
      resident("lucia", "Lucía Vega", ["home-vega"], [
        { id: "l-out", from: "home-vega", to: "dia-market", departure: "09:30", mode: "Walk", minutes: 18, party: "dia-run", channels: ["Building chat"] },
        { id: "l-back", from: "dia-market", to: "home-vega", departure: "10:15", mode: "Walk", minutes: 18, party: "dia-run", channels: ["Building chat"] },
      ]),
      resident("rosa", "Rosa Paz", ["home-rosa"]),
      resident("tomas", "Tomás Vidal", ["home-tomas"], [
        { id: "t-out", from: "home-tomas", to: "dia-market", departure: "09:30", mode: "Walk", minutes: 18, party: "dia-run", channels: ["Building chat"] },
        { id: "t-back", from: "dia-market", to: "home-tomas", departure: "10:15", mode: "Walk", minutes: 18, party: "dia-run", channels: ["Building chat"] },
      ]),
      resident("vale", "Valeria Sosa", ["home-sosa"], [
        { id: "v-out", from: "home-sosa", to: "dia-market", departure: "09:32", mode: "Walk", minutes: 18, channels: ["Building chat"] },
        { id: "v-back", from: "dia-market", to: "home-sosa", departure: "10:12", mode: "Walk", minutes: 18, channels: ["Building chat"] },
      ]),
      resident("nico", "Nico Costa", ["home-nico", "dia-market"], [
        { id: "n-out", from: "home-nico", to: "dia-market", departure: "07:40", mode: "Walk", minutes: 18, channels: [] },
        { id: "n-back", from: "dia-market", to: "home-nico", departure: "15:00", mode: "Walk", minutes: 18, channels: [] },
      ]),
    ],
    relations: [
      { id: "r1", from: "rosa", to: "lucia", type: "Relies on", note: "Groceries" },
      { id: "r2", from: "vale", to: "lucia", type: "Knows", note: "School" },
    ],
  };
}

describe("coordinated supermarket chat", () => {
  it("coordinates shared supermarket trips in the building chat using only real flat residents", () => {
    const s = neighbourhood();
    const realIds = new Set(s.people.map((p) => p.id));
    const mara = s.people.find((p) => p.id === "mara")!;
    const before = phoneInbox(s, mara, 9 * 60 + 10);
    const building = before.rooms.find((r) => r.topic === "neighbours");
    expect(building).toBeDefined();
    expect(building!.members.every((id) => realIds.has(id))).toBe(true);
    expect(building!.members.some((id) => id.startsWith("contact:"))).toBe(false);

    const preTrip = before.messages.filter((m) => m.source === "trip" && m.target.id === building!.id);
    expect(preTrip.length).toBeGreaterThanOrEqual(4);
    expect(preTrip.every((m) => m.from.type === "person" && realIds.has(m.from.id))).toBe(true);
    expect(preTrip.map((m) => m.from.id)).toEqual(expect.arrayContaining(["rosa", "lucia", "tomas", "vale", "nico"]));
    expect(preTrip.some((m) => /Día supermarket/u.test(textOf(m)) && /09:30/u.test(textOf(m)))).toBe(true);

    const after = phoneInbox(s, mara, 11 * 60);
    const allTrip = after.messages.filter((m) => m.source === "trip" && m.target.id === building!.id);
    expect(allTrip.length).toBeGreaterThan(preTrip.length);
    expect(allTrip.some((m) => /Back from Día supermarket/u.test(textOf(m)))).toBe(true);
  });
});
