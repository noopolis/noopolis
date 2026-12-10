import assert from "node:assert/strict";
import { test } from "vitest";
import { familyMemberName, groupPurpose, householdFamily, suggestGroupName, suggestMemberName, suggestPersonName, suggestRole } from "./suggested-names.ts";

const fixed = (n: number) => () => n;

test("names fit the city and never repeat one already taken", () => {
  assert.equal(suggestPersonName([], "amsterdam", fixed(0)), "Daan de Vries");
  assert.equal(suggestPersonName(["Daan de Vries"], "amsterdam", fixed(0)), "Sanne de Vries", "a first name nobody has yet");
  assert.equal(suggestPersonName([], "pompeii", fixed(0)), "Marcus Valerius");
  assert.equal(suggestPersonName([], "city", fixed(0)), "Maya Johnson");
  assert.equal(suggestGroupName("Household", [], "amsterdam", fixed(0)), "de Vries family");
  assert.equal(suggestGroupName("Household", [], "pompeii", fixed(0)), "House of Valerius");
  assert.equal(suggestMemberName([], "de Vries family", "amsterdam", fixed(0.5)), "Sem de Vries");
  assert.match(suggestGroupName("Organization", [], "paris", fixed(0)), /^Martin /);
  assert.equal(suggestGroupName("Circle", ["Book Club"], undefined, fixed(0)), "Book Club 2");
});

test("each group type starts with a purpose and its members with a role", () => {
  assert.match(groupPurpose("Household"), /live/);
  assert.match(groupPurpose("Organization"), /work/);
  assert.equal(suggestRole("Household"), "Resident");
  assert.equal(suggestRole(undefined), "");
});

test("a company never starts with two people of the same first name", () => {
  const taken: string[] = [];
  for (let i = 0; i < 24; i++) taken.push(suggestPersonName(taken, "city"));
  assert.equal(new Set(taken.map((name) => name.split(" ")[0])).size, taken.length);
  const family: string[] = [];
  for (let i = 0; i < 6; i++) family.push(suggestMemberName(family, "de Vries family", "amsterdam"));
  assert.equal(new Set(family.map((name) => name.split(" ")[0])).size, family.length);
});

test("a workplace's roles fit its building, else its name, and only one person runs it", () => {
  assert.equal(suggestRole("Organization", { use: "office", name: "Mulder Bakery" }), "Manager");
  assert.equal(suggestRole("Organization", { use: "cafe" }), "Owner");
  assert.equal(suggestRole("Organization", { use: "shop", name: "Mulder Bakery" }), "Head baker");
  assert.equal(suggestRole("Organization", { use: "shop", name: "Visser Trading Co." }), "Shopkeeper");
  assert.equal(suggestRole("Organization", { use: "house", name: "Visser Trading Co." }), "Manager");
  const office: string[] = [];
  for (let i = 0; i < 4; i++) office.push(suggestRole("Organization", { use: "office" }, office));
  assert.deepEqual([office[0], new Set(office).size, office.includes("Shop assistant")], ["Manager", 4, false]);
  assert.equal(suggestRole("Household", { use: "cafe" }), "Resident");
});

test("a household's people share its family name, a city's or one the user typed", () => {
  assert.equal(householdFamily("Okafor family", "amsterdam"), "Okafor");
  assert.equal(householdFamily("House of Claudius", "pompeii"), "Claudius");
  assert.equal(householdFamily("Book Club"), undefined);
  assert.match(suggestMemberName([], "Okafor family", "amsterdam"), / Okafor$/);
  assert.equal(familyMemberName("Femke Smit", "Okafor family", "amsterdam"), "Femke Okafor");
  assert.equal(familyMemberName("Nikias of Melite", "House in Alopeke", "classical-athens"), "Nikias of Alopeke");
});
