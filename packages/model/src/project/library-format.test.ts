import assert from "node:assert/strict";
import { test } from "vitest";
import { agentDefinition, memoryEntries, readDefinition } from "./library-format.ts";
import { demo } from "./model.ts";

test("a Library agent keeps the runtime it was saved with, since it is no body in a world", () => {
  const person = structuredClone(demo().people[0]!);
  delete person.mind;
  person.runtime = "daimon";
  const definition = readDefinition("agent", agentDefinition(person));
  assert.ok("agent" in definition);
  assert.equal(definition.agent.runtime, "daimon");
  assert.equal(definition.agent.teamIds, undefined);
  assert.equal(definition.agent.id, person.id);
});

test("a Library agent may carry the id the check wraps it in", () => {
  for (const id of ["profile", "profile-team", "profile-1-team"]) {
    const person = { ...structuredClone(demo().people[0]!), id };
    const definition = readDefinition("agent", agentDefinition(person));
    assert.ok("agent" in definition);
    assert.equal(definition.agent.id, id);
  }
});

test("a starting memory splits into one memory per bullet or paragraph, without headings", () => {
  const markdown = "# Field notebook\n\n- I ride the evening bus.\n- The archive keeps old maps,\n  dated by hand.\n\nI check dates first.\nAlways.\n\n1. Tips come at closing time.\n";
  assert.deepEqual(memoryEntries(markdown), [
    "I ride the evening bus.", "The archive keeps old maps, dated by hand.", "I check dates first. Always.", "Tips come at closing time.",
  ]);
  assert.deepEqual(memoryEntries("# Only a heading\n\n"), []);
});
