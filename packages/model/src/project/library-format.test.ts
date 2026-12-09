import assert from "node:assert/strict";
import { test } from "vitest";
import { agentDefinition, readDefinition } from "./library-format.ts";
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
