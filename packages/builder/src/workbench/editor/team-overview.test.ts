import { describe, expect, it } from "vitest";
import type { Society } from "@noopolis/model";
import { amsterdamSociety } from "../../simulation/cities/index.ts";
import { teamOverview } from "./team-overview.ts";

describe("teamOverview", () => {
  it("reads Amsterdam's hub, featured places and first household from the design", () => {
    const s = amsterdamSociety(), view = teamOverview(s);
    expect(view?.hub).toEqual({ id: s.id, name: "Amsterdam", detail: "63 people · 23 places" });
    expect(view?.places.map((p) => [p.name, p.art])).toEqual([
      ["Herengracht Guild Bank", "bank"], ["Stadhuis op de Dam", "hall"], [expect.any(String), "work"],
    ]);
    for (const place of view?.places ?? []) {
      const staff = s.people.filter((p) => p.teamIds.includes(place.id)).length;
      expect(place.detail).toBe(staff + " staff");
    }
    expect(view?.household.name).toBe("De Vries household");
    expect(view?.household.members.map((m) => [m.name, m.role])).toEqual([["Pieter", "Window host"], ["Anneke", "Nurse"], ["Sem", "Pupil"]]);
  });

  it("has no overview without a household that has members", () => {
    const s = amsterdamSociety();
    const empty: Society = { ...s, people: s.people.map((p) => ({ ...p, teamIds: p.teamIds.filter((id) => !id.startsWith("home-")) })) };
    expect(teamOverview(empty)).toBeNull();
  });
});
