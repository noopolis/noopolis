import { test } from "vitest";
import assert from "node:assert/strict";
import { characterDressingSchema, outfitOf, type CharacterDressing } from "./character-dressing.ts";
import { personSchema } from "../project/schema.ts";

const roman: CharacterDressing = characterDressingSchema.parse({
  roles: { civilian: { outfit: "tunic" }, police: { outfit: "vigiles-kit" }, government: { outfit: "toga-praetexta" }, judge: { outfit: "magistrate-toga" } },
  places: { "city-hall": "toga-praetexta", courthouse: "magistrate-toga" },
  variety: ["stola-palla", "worker-cloak"],
});

test("an agent is dressed by its civic role, then by the civic place it works in, then as a civilian", () => {
  assert.equal(outfitOf(roman, { id: "a", civicRole: "judge" }, ["city-hall"]), "magistrate-toga");
  assert.equal(outfitOf(roman, { id: "a", civicRole: "police" }), "vigiles-kit");
  assert.equal(outfitOf(roman, { id: "a" }, ["office", "city-hall"]), "toga-praetexta");
  assert.equal(outfitOf(roman, { id: "a", civicRole: "civilian" }, ["courthouse"]), "magistrate-toga");
  const everyday = new Set(Array.from({ length: 40 }, (_, i) => outfitOf(roman, { id: "agent-" + i }, ["office"])));
  assert.deepEqual([...everyday].sort(), ["stola-palla", "tunic", "worker-cloak"], "civilians wear a few everyday variants");
  assert.equal(outfitOf(roman, { id: "agent-7" }), outfitOf(roman, { id: "agent-7" }), "the same agent always wears the same");
  assert.equal(outfitOf(undefined, { id: "a", civicRole: "judge" }), undefined, "a skin that dresses no one keeps the bare robot");
});

test("a civic role is an optional role id of a person", () => {
  const person = { id: "p", name: "P", role: "Clerk", story: "", goal: "", instructions: "", teamIds: [], tools: [] };
  assert.equal(personSchema.safeParse({ ...person, civicRole: "government" }).success, true);
  assert.equal(personSchema.safeParse({ ...person, civicRole: "Emperor!" }).success, false, "a role is a catalog id");
  assert.equal(personSchema.safeParse(person).success, true);
});
