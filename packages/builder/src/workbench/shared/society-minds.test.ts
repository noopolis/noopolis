import assert from "node:assert/strict";
import { test } from "vitest";
import { emptySociety, setAgentMind, type Person, type Society } from "@noopolis/model";
import { agentMind, withSteeredAgents } from "./society-minds.ts";

const person = (id: string): Person => ({ id, name: id, role: "", portrait: -1, traits: [], story: "", goal: "", instructions: "", tools: [], teamIds: [] });
const society = (): Society => ({ ...emptySociety("S"), people: [person("a"), person("b"), person("c")] });

test("minds come from the project: mechanical by default, and only steering bodies move their walkers", () => {
  const s = society();
  assert.deepEqual(agentMind(s, s.people[0]!), { body: "mechanical", rules: "deterministic", voice: false });
  setAgentMind(s.people[0]!, { body: "llm" });
  setAgentMind(s.people[1]!, { voice: true });
  setAgentMind(s.people[2]!, { rules: "stochastic" });
  assert.deepEqual(agentMind(s, s.people[0]!), { body: "llm", rules: "deterministic", voice: false });
  assert.deepEqual(withSteeredAgents(s).liveSession?.agents, ["a", "c"]);
  const plain = society();
  assert.equal(withSteeredAgents(plain), plain);
});
