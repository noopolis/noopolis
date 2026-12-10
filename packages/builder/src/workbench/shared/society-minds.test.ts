import assert from "node:assert/strict";
import { test } from "vitest";
import { clothesOf, defaultDressRules, emptySociety, setAgentMind, type Person, type Society } from "@noopolis/model";
import { agentMind, clothingRules, profileRunAgents, withSteeredAgents } from "./society-minds.ts";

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

test("a run dresses its minds only while Clothing is installed, in their own clothes or the population's", () => {
  const s = society();
  setAgentMind(s.people[0]!, { rules: "stochastic" });
  s.people[0]!.clothes = { preset: "warm" };
  setAgentMind(s.people[1]!, { body: "llm" });
  assert.equal(clothingRules(s), undefined);
  assert.equal(profileRunAgents(s)[0]?.clothes, undefined);
  s.liveSession = { clothing: { coatBelowC: 9 } };
  assert.deepEqual(clothingRules(s), { coatBelowC: 9, umbrellaFrom: defaultDressRules.umbrellaFrom });
  const [first, second] = profileRunAgents(s);
  assert.deepEqual(first?.clothes, { head: "hat", top: "sweater", legs: "trousers", feet: "boots", outerwear: "coat" });
  assert.deepEqual(second?.clothes, clothesOf(s, s.people[1]!));
});
