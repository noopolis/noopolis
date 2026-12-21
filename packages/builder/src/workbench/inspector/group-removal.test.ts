import assert from "node:assert/strict";
import { test } from "vitest";
import { emptySociety, teamFields, type Person, type Society } from "@noopolis/model";
import { removeGroup } from "./group-removal.ts";

const person = (id: string, teamIds: string[]): Person => ({ id, name: id, teamIds, role: "", tools: [], story: "", goal: "", instructions: "" });
function town(): Society {
  const s: Society = emptySociety("Town");
  s.teams.push({ ...teamFields("bakker", "Bakker family"), groupType: "Household", mapSymbol: "house" });
  s.people.push(person("ana", ["bakker"]), person("mia", ["bakker"]));
  return s;
}

test("removing a household can take its people with it, or leave them in the world", () => {
  const kept = town();
  assert.match(removeGroup(kept, "bakker") ?? "", /moved up one level/);
  assert.deepEqual(kept.people.map((p) => p.id), ["ana", "mia"]);
  const gone = town();
  assert.equal(removeGroup(gone, "bakker", true), "Bakker family removed with its 2 people.");
  assert.deepEqual(gone.people, []);
  assert.ok(!gone.teams.some((team) => team.id === "bakker"));
});
