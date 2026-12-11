import assert from "node:assert/strict";
import { test } from "vitest";
import { teamFields, type Person } from "@noopolis/model";
import { pickedPresets, projectFromTemplate, registryDocument } from "../simulation/catalog/index.ts";
import { gridSociety } from "../simulation/cities/index.ts";
import { morningStart, noteKnownPeople, settleAdded } from "./project-actions.ts";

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

test("a picked scene set in one place starts in real time, a picked city at a minute per second", () => {
  const speeds = Object.fromEntries(pickedPresets().map(({ template }) => {
    const project = projectFromTemplate(template);
    morningStart(project);
    return [template.id, project.liveSession?.speed];
  }));
  assert.deepEqual(speeds, {
    "society-amsterdam": 60, "society-scene-brewed-awakening": 1, "society-scene-covid-couple": 1, "society-scene-clank-and-slop": 1,
  });
});

test("a new city plays at a minute a second, and the Brewed Awakening scene opens at real time", () => {
  const city = gridSociety(6);
  morningStart(city);
  assert.equal(city.liveSession?.speed, 60);
  const cafe = registryDocument("society/scene-brewed-awakening");
  morningStart(cafe);
  assert.equal(cafe.liveSession?.speed, 1, "the café plays at 1x");
  assert.equal(cafe.liveSession?.startMinute, 7 * 60);
});
