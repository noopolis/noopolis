import assert from "node:assert/strict";
import { test } from "vitest";
import { robotFacesIn } from "./agent-body.ts";
import { teamFields } from "./model.ts";
import { jobOf } from "./person-role.ts";
import type { Person, Society, Team } from "./schema.ts";

const place = (id: string, name: string, extra: Partial<Team> = {}): Team => ({ ...teamFields(id, name, "town", "gold"), ...extra });
const person = (id: string, teamIds: string[], extra: Partial<Person> = {}): Person =>
  ({ id, name: id, role: "Resident", story: "", goal: "", instructions: "", teamIds, tools: [], ...extra });
// A new simulation: one family whose members all start as "Resident", a bakery and a school with a teacher.
const town = (): Society => ({
  id: "town", name: "Town", description: "", relations: [],
  teams: [
    place("smit", "Smit family", { groupType: "Household", mapSymbol: "house" }),
    place("bakery", "Jordaan Bakery", { groupType: "Organization", buildingUse: "shop" }),
    place("school", "Jordaan Primary School", { groupType: "Organization", mapSymbol: "school" }),
    place("visser", "Visser family", { groupType: "Household", mapSymbol: "house" }),
  ],
  people: [
    person("gijs", ["smit", "bakery"], { householdRole: "adult" }),
    person("lieke", ["smit"], { householdRole: "adult" }),
    person("stijn", ["smit", "school"], { age: 14 }),
    person("sem", ["smit", "school"], { householdRole: "child" }),
    person("anouk", ["visser", "school"], { role: "" }),
    person("pieter", ["visser", "school"]),
    person("floor", ["visser"]),
  ],
});

test("a new simulation's people read as their age and work, not all as Resident", () => {
  const s = town(), roles = Object.fromEntries(s.people.map((p) => [p.id, jobOf(s, p)]));
  assert.deepEqual(roles, {
    gijs: "Head baker", lieke: "Parent", stijn: "Teen", sem: "Child", anouk: "Head teacher", pieter: "Teacher", floor: "Resident",
  });
});

test("a role typed in stands", () => {
  const s = town(), gijs = s.people[0] as Person;
  gijs.role = "Pastry chef";
  assert.equal(jobOf(s, gijs), "Pastry chef");
});

test("a simulation's people have faces, an organization's agents may be robots", () => {
  assert.equal(robotFacesIn({ projectType: "society" }, true), false);
  assert.equal(robotFacesIn({}, true), false);
  assert.equal(robotFacesIn({ projectType: "organization" }, true), true);
  assert.equal(robotFacesIn({ projectType: "organization" }, false), false);
});
