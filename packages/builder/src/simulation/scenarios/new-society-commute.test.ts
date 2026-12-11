// A society a user starts in an empty Amsterdam: a family of three and a company of three. Every worker reaches work
// and gets home. The city's vans and taxis once stopped at the family home, and their couriers stood inside it on
// the spots the family leaves from, so the family stayed jammed at its own door all day.
import assert from "node:assert/strict";
import { test } from "vitest";
import { settleWhereabouts, teamFields, type Person, type Society } from "@noopolis/model";
import { blankProject } from "../catalog/index.ts";
import { projectFiles } from "../export/index.ts";
import { sessionInput } from "../live/index.ts";
import { loadEngine } from "../world/world-test-support.ts";

const { playSession } = await loadEngine();
const person = (id: string, teamIds: string[]): Person =>
  ({ id, name: id, teamIds, role: "", tools: [], story: "", goal: "", instructions: "" });

function canalStreet(): Society {
  const project = blankProject("Canal Street Society", "society", "amsterdam");
  // The seed of a playtest whose family never reached work.
  project.id = "canal-street-society-d2bf754e";
  project.teams.push(
    { ...teamFields("mulder", "Mulder family"), groupType: "Household", mapSymbol: "house" },
    { ...teamFields("meijer", "Meijer Trading Co."), groupType: "Organization", mapSymbol: "office" },
  );
  project.people.push(...["lieke", "marit", "noor"].map((id) => person(id, ["mulder"])),
    ...["daan", "sem", "eva"].map((id) => person(id, ["meijer"])));
  settleWhereabouts(project, project.people);
  return project;
}

test("in a new Amsterdam society every worker gets to work and home again", () => {
  const project = canalStreet();
  const homes = new Map(project.people.map((p) => [p.id, project.teams.find((t) => t.groupType === "Household" && p.teamIds.includes(t.id))?.id]));
  const expected = project.people.flatMap((p) => [p.id + "@meijer", p.id + "@" + homes.get(p.id)]);
  const input = sessionInput(projectFiles(project)), session = playSession(input);
  const reached = new Set<string>();
  for (let tick = 0; tick < (input.settings.passTicks ?? 17280); tick++)
    for (const event of session.step().events)
      if (event.kind === "presence.arrived" && tick > 0) reached.add(event.actor + "@" + String(event.payload.place));
  assert.deepEqual(expected.filter((trip) => !reached.has(trip)), []);
}, 300000);
