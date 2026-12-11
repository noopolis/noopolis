// A small ward with a council in its city hall, a police post and a civilian, for the civic tests.
import type { Person, Society } from "../project/schema.ts";
import { defaultCivicRoles, type Civics } from "./civics-schema.ts";

const person = (id: string, name: string, role: string, teamIds: string[], civicRole?: string): Person => ({
  id, name, role, story: "", goal: "", instructions: "", teamIds, tools: [], ...(civicRole ? { civicRole } : {}),
});

export function wardCivics(): Civics {
  return {
    roles: structuredClone([...defaultCivicRoles]),
    government: { name: "Ward Council", seat: "hall" },
    rulebook: {
      name: "Ward Code",
      rules: [{ id: "quiet-hours", title: "Quiet hours", attributes: [], deontic: "must-not", aim: "play loud music",
        conditions: "after 22:00 in residential streets", orElse: "a fine of 20 credits", version: 1 }],
    },
    agenda: [
      { kind: "enact", id: "bike-lanes", day: 0, time: "00:02", by: "ada", rule: { id: "bike-lanes", title: "Bike lanes", attributes: ["civilian"],
        deontic: "must", aim: "keep bike lanes clear", conditions: "at all times", orElse: "the vehicle is towed" } },
      { kind: "report", id: "noise-report", day: 0, time: "00:04", by: "bo", ruleId: "quiet-hours", subject: "cy", note: "Music at midnight." },
      { kind: "amend", id: "quiet-later", day: 0, time: "00:06", by: "ada", rule: { id: "quiet-hours", title: "Quiet hours", attributes: [],
        deontic: "must-not", aim: "play loud music", conditions: "after 23:00 in residential streets", orElse: "a fine of 20 credits" } },
    ],
  };
}

export function ward(): Society {
  const team = (id: string, name: string, buildingUse: string) => ({
    id, name, parentId: null, color: "blue", description: "", mode: "swarm", dynamics: "", groupType: "Organization", buildingUse,
  });
  return {
    id: "ward", name: "Ward", description: "A small ward.", relations: [],
    teams: [team("hall", "City Hall", "city-hall"), team("post", "Police Post", "police-station"), team("homes", "Homes", "office")],
    people: [person("ada", "Ada", "Mayor", ["hall"], "mayor"), person("bo", "Bo", "Officer", ["post"], "police"),
      person("cy", "Cy", "Baker", ["homes"], "civilian")],
    civics: wardCivics(),
  };
}
