import { test } from "vitest";
import assert from "node:assert/strict";
import { civicIdFrom, fitCivicRoles, pruneCivics, saveCivics, seatGovernment, startingCivics } from "./civic-edits.ts";
import { ward } from "./civics-test-support.ts";

test("when its seat and lawmaker leave, the government and their agenda go; other items stay", () => {
  const s = ward();
  pruneCivics(s, new Set(["hall"]), new Set(["ada"]));
  assert.equal(s.civics?.government, undefined);
  assert.deepEqual(s.civics?.agenda.map((c) => c.id), ["noise-report"]);
  const civilians = ward();
  pruneCivics(civilians, new Set(), new Set(["cy"]));
  const report = civilians.civics?.agenda.find((c) => c.id === "noise-report");
  assert.ok(report?.kind === "report" && report.subject === undefined, "a report about someone who left keeps its note");
  const guest = ward();
  const eve = guest.people[2];
  if (eve) eve.civicRole = "aedile";
  fitCivicRoles(guest);
  assert.equal(guest.people[2]?.civicRole, undefined);
});

test("a new order seats its government in the first city hall", () => {
  const s = ward();
  const civics = startingCivics(s);
  assert.deepEqual(civics.government, { name: "Ward Council", seat: "hall" });
  assert.equal(civics.rulebook.name, "Ward Civic Code");
  delete s.civics;
  saveCivics(s, civics, { ada: "legislator" });
  assert.equal(s.people[0]?.civicRole, "legislator");
  assert.equal(s.people[1]?.civicRole, undefined, "an agent left out holds no role");
});

test("ids come from names and never repeat", () => {
  assert.equal(civicIdFrom("Night Watch", []), "night-watch");
  assert.equal(civicIdFrom("Night Watch", ["night-watch"]), "night-watch-2");
  assert.equal(civicIdFrom("12 Tables!", []), "tables");
  assert.equal(civicIdFrom("", []), "item");
});

test("an edit that breaks the order changes nothing and says why", () => {
  const s = ward(), before = structuredClone(s);
  const civics = structuredClone(s.civics);
  assert.ok(civics);
  civics.roles = civics.roles.filter((role) => role.id !== "police");
  assert.throws(() => saveCivics(s, civics), /Bo has no role that may report violations/);
  assert.deepEqual(s, before);
  saveCivics(s, undefined, {});
  assert.equal(s.civics, undefined);
});

test("seating a government puts its mayor and council in the town hall, with a working day there for newcomers", () => {
  const s = ward();
  s.teams.push({ ...s.teams[2]!, id: "home-visser", name: "Visser household", groupType: "Household", buildingUse: undefined });
  s.people.push({ id: "mila", name: "Mila Visser", role: "Mayor", story: "", goal: "", instructions: "", teamIds: ["home-visser"], tools: [] });
  seatGovernment(s, { seat: "hall", mayor: "mila", council: ["cy"] });
  const mila = s.people.find((p) => p.id === "mila")!, cy = s.people.find((p) => p.id === "cy")!, ada = s.people.find((p) => p.id === "ada")!;
  assert.equal(mila.civicRole, "mayor");
  assert.deepEqual(mila.teamIds, ["home-visser", "hall"]);
  assert.deepEqual(mila.trips?.map((t) => t.departure + " " + t.to), ["09:00 hall", "17:00 home-visser"]);
  assert.equal(cy.civicRole, "legislator");
  assert.ok(cy.teamIds.includes("hall"));
  assert.equal(cy.trips, undefined, "no home of their own, so no new routine");
  assert.equal(ada.civicRole, undefined, "the old mayor steps down");
  assert.deepEqual(s.civics?.agenda.map((c) => c.by), ["mila", "bo", "mila"], "her scheduled laws pass to the new mayor");
  assert.equal(s.civics?.government?.seat, "hall");
  assert.throws(() => seatGovernment(s, { seat: "homes", mayor: "mila", council: [] }), /city hall/);
  assert.equal(s.civics?.government?.seat, "hall", "a refused seating leaves the project as it was");
});
