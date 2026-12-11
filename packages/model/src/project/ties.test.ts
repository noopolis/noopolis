import assert from "node:assert/strict";
import { test } from "vitest";
import { teamFields } from "./model.ts";
import type { Person, Society } from "./schema.ts";
import { addTie, householdPairs, isMutualTie, tieBetween, tieSentence } from "./ties.ts";

const person = (id: string, extra: Partial<Person> = {}): Person =>
  ({ id, name: id, role: "", story: "", goal: "", instructions: "", teamIds: ["home"], tools: [], ...extra });
const family = (): Society => ({
  id: "town", name: "Town", description: "", relations: [],
  teams: [{ ...teamFields("home", "Smit family"), groupType: "Household" }],
  people: [person("gijs"), person("lieke"), person("sem", { householdRole: "child" })],
});

test("family and partner ties hold both ways, so the other end never adds a second one", () => {
  const s = family();
  assert.equal(addTie(s, "lieke", "gijs", "Partner").added, true);
  assert.equal(addTie(s, "gijs", "lieke", "Partner").added, false, "Gijs is already Lieke's partner");
  assert.equal(addTie(s, "sem", "lieke", "family").added, true);
  assert.equal(addTie(s, "lieke", "sem", "Family").added, false);
  assert.equal(s.relations.length, 2);
  assert.ok(tieBetween(s, "gijs", "lieke", "Partner"));
});

test("a one-way kind stays one-way", () => {
  const s = family();
  addTie(s, "lieke", "gijs", "Manages");
  assert.equal(isMutualTie("Manages"), false);
  assert.equal(tieBetween(s, "gijs", "lieke", "Manages"), undefined);
  assert.equal(addTie(s, "gijs", "lieke", "Manages").added, true, "Gijs can manage Lieke as well");
});

test("a tie reads as a plain sentence, both ways for family and partners", () => {
  assert.equal(tieSentence("Lieke", "Partner", "Gijs"), "Lieke and Gijs are partners.");
  assert.equal(tieSentence("Lieke", "Family", "Sem"), "Lieke and Sem are family.");
  assert.equal(tieSentence("Lieke", "Manages", "Gijs"), "Lieke manages Gijs.");
});

test("a household offers its two adults as partners and everyone else as family, with the ties they have", () => {
  const s = family();
  addTie(s, "sem", "gijs", "Family");
  const pairs = householdPairs(s, s.teams[0]!);
  const pair = (a: string, b: string) => pairs.find((p) => p.a.id === a && p.b.id === b);
  assert.equal(pairs.length, 3);
  assert.equal(pair("gijs", "lieke")?.suggested, "Partner");
  assert.equal(pair("gijs", "lieke")?.tie, undefined);
  assert.equal(pair("lieke", "sem")?.suggested, "Family");
  assert.equal(pair("gijs", "sem")?.tie?.type, "Family", "a tie made the other way round counts");
});
