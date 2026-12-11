import assert from "node:assert/strict";
import { test } from "vitest";
import { teamFields, type Person } from "@noopolis/model";
import { gridSociety } from "../simulation/cities/index.ts";
import { noteKnownPeople, settleAdded } from "./project-actions.ts";

test("people in a group still being set up get no homes or jobs until it is added, and then the user is told", () => {
  const s = gridSociety(6);
  noteKnownPeople(s);
  const office = { ...teamFields("night-press", "Night Press"), groupType: "Organization", mapSymbol: "office" };
  const staff: Person[] = ["Ada Vos", "Bo Kok"].map((name) => ({ id: name.toLowerCase().replace(" ", "-"), name, role: "Clerk",
    story: "", goal: "", instructions: "", tools: [], teamIds: [office.id] }));
  s.teams.push(office);
  s.people.push(...staff);
  const teams = s.teams.length;
  assert.equal(settleAdded(s, true), "", "nothing is made while the draft is open");
  assert.equal(s.teams.length, teams);
  const note = settleAdded(s);
  assert.equal(s.teams.length, teams + 1, "adding it makes the staff one shared home");
  assert.match(note, /^Made Night Press homes so new people have a home\./);
  assert.equal(settleAdded(s), "", "a later save says nothing new");
});
