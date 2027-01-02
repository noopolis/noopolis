import assert from "node:assert/strict";
import { test, vi } from "vitest";
import { clothesOf, defaultDressRules, emptySociety, jungianParts, setAgentMind, setInnerModel, setInnerParts, setOwnChoice, validateSociety, type Person, type Society } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import type { ProvidersState } from "./model-providers.ts";
import { startingMemoryOf, agentMind, clothingRules, innerRunModel, profileRunAgents, runsInWorld, startProfileRun, withSteeredAgents } from "./society-minds.ts";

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
  // A stationary body thinks and talks but never walks: no mind steers it, and the world keeps it at its post.
  s.people[0]!.stationary = true;
  assert.deepEqual(withSteeredAgents(s).liveSession?.agents, ["c"]);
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

test("a run applies a loadout's parts only while their packages are installed, and again once they are", () => {
  const s = society();
  const cash = { id: "cash", kind: "money" as const, label: "cash", count: 5 }, card = { id: "card", kind: "token" as const, label: "credit card", count: 1 };
  Object.assign(s.people[0]!, { items: [cash, card], clothes: { preset: "light" }, bank: { balance: 70 } });
  setAgentMind(s.people[0]!, { rules: "stochastic" });
  const [bare] = profileRunAgents(s);
  assert.deepEqual([bare?.items, bare?.bank, bare?.clothes], [[cash], undefined, undefined]);
  assert.equal(s.people[0]!.items?.length, 2);
  s.liveSession = { banking: { balance: 100, creditLimit: 200 }, clothing: {} };
  const [full] = profileRunAgents(s);
  assert.deepEqual([full?.items, full?.bank, full?.clothes], [[cash, card], { balance: 70, creditLimit: 200 }, { top: "shirt", legs: "shorts", feet: "sandals" }]);
});

test("while Banking is installed the world run takes agents on default rules that hold a card or are paid a wage", () => {
  const s = society();
  const card = { id: "card", kind: "token" as const, label: "debit card", count: 1 };
  s.people[0]!.items = [card];
  s.people[1]!.teamIds = ["cafe"];
  s.teams = [...s.teams, { id: "cafe", name: "Cafe", parentId: null, color: "gold", description: "", mode: "swarm", leadId: null, dynamics: "", groupType: "Team",
    bundles: [{ bundle: "room-with-rules" }, { bundle: "counter-service", params: { staff: ["b"] } }, { bundle: "payroll" }] }];
  assert.deepEqual(profileRunAgents(s).map((agent) => agent.id), []);
  s.liveSession = { banking: { balance: 100, creditLimit: 200 } };
  assert.deepEqual(profileRunAgents(s).map((agent) => [agent.id, agent.body, agent.rules]), [["a", "mechanical", "deterministic"], ["b", "mechanical", "deterministic"]]);
  assert.equal(runsInWorld(s)(s.people[2]!), false);
});

test("an inner mind runs as one person: its parts ride along bodiless, on one model, the first chat model by default", () => {
  const s = society();
  setInnerParts(s.people[0]!, jungianParts("animus"));
  const [mara, ...rest] = profileRunAgents(s);
  assert.equal(rest.length, 0, "parts are not people: only the person with them runs");
  assert.deepEqual(mara?.parts?.map((part) => part.name), ["Persona", "Ego", "Shadow", "Self", "Animus"]);
  assert.equal(mara?.body, "mechanical");
  const endpoint = (models: string[]): ProvidersState => ({ memorySearch: "", providers: [{ id: "local", type: "endpoint", label: "Local", baseUrl: "http://x/v1", models: models.map((id) => ({ id, kind: "chat" })) }] });
  assert.equal(innerRunModel(s, s.people[0]!, endpoint(["small", "big"]))?.ref, "local/small");
  setInnerModel(s.people[0]!, "local/big");
  assert.equal(innerRunModel(s, s.people[0]!, endpoint(["small", "big"]))?.ref, "local/big");
  assert.equal(innerRunModel(s, s.people[0]!, { memorySearch: "", providers: [] }), null, "no model: the parts stay quiet");
  assert.equal(innerRunModel(s, s.people[1]!, endpoint(["small"])), null, "one voice: no inner model");
});

test("random and AI bodies know their household's meals: the AI from its brief, the random body by its times", () => {
  const s = society();
  s.teams.push({ id: "home", name: "Smit family", parentId: s.rootGroupId ?? null, color: "blue", description: "", mode: "swarm", dynamics: "", groupType: "Household" });
  s.people[0]!.teamIds = ["home"];
  s.people[1]!.teamIds = ["home"];
  setAgentMind(s.people[0]!, { body: "llm" });
  setAgentMind(s.people[1]!, { rules: "stochastic" });
  s.people[0]!.trips = [{ id: "opening", from: "home", to: "cafe", departure: "06:30", minutes: 10, mode: "Walk", channels: [] }];
  const [ai, random] = profileRunAgents(s);
  assert.match(ai?.brief ?? "", /Your usual day: 06:30 to cafe/);
  assert.match(ai?.brief ?? "", /Your household eats breakfast at \d\d:\d\d and dinner at \d\d:\d\d together at home in the kitchen/u);
  assert.deepEqual(random?.meals?.map((meal) => meal.kind), ["breakfast", "dinner"]);
});

test("talk keeps to a person's duties: where they work, the organization it belongs to, the goal and the instructions, no meals", () => {
  const s = society();
  const team = (id: string, name: string, parentId: string | null, groupType: string, description: string) =>
    s.teams.push({ id, name, parentId, color: "green", description, mode: "swarm", dynamics: "", groupType });
  team("paper", "Clank & Slop", null, "Organization", "A newsroom that ships one paper a day.");
  team("desk", "Editors' desk", "paper", "Team", "The lineup and every review verdict.");
  team("home", "Smit family", null, "Household", "");
  Object.assign(s.people[0]!, { teamIds: ["home", "desk"], goal: "Commission a defensible lineup.", instructions: "Hear the pitches." });
  s.people[0]!.trips = [{ id: "conference", from: "desk", to: "paper/common", departure: "09:28", minutes: 1, mode: "Walk", channels: [] }];
  setAgentMind(s.people[0]!, { voice: true });
  const [brass] = profileRunAgents(s);
  assert.equal(brass?.duties, "You work at Editors' desk, part of Clank & Slop. A newsroom that ships one paper a day. The lineup and every review verdict."
    + " Commission a defensible lineup. Hear the pitches.");
  assert.match(brass?.brief ?? "", /09:28 to Clank & Slop\b/, "a room on the schedule goes by its place's name");
});


test("automatic memories enter the existing seed path only on promotion", () => {
  const s = society();
  s.population = "population/amsterdam-centre";
  const worker = s.people[0]!;
  worker["promotedFrom"] = "cashiers.5";
  setAgentMind(worker, { body: "mechanical" });
  assert.deepEqual(startingMemoryOf(s), {});
  worker.seed = "Keep the counter clear.";
  setAgentMind(worker, { body: "llm" });
  const hydrated = startingMemoryOf(s);
  assert.match(hydrated.a!, /^Keep the counter clear.\nYesterday: /);
  assert.deepEqual(hydrated, startingMemoryOf(s));
  s.population = "population/berlin";
  assert.deepEqual(startingMemoryOf(s), { a: worker.seed });
});

test("people who decide alone bring the saved life and voice sheet that stand with them in the scene", () => {
  const sent: Record<string, unknown>[] = [], life = { form: "life-saved", person: "a" }, voiceSheet = { form: "voice-1", person: "a" };
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("Worker", class extends EventTarget { postMessage(message: Record<string, unknown>) { sent.push(message); } });
  const s = society();
  for (const person of s.people) setAgentMind(person, { body: "llm" });
  Object.assign(s.people[0]!, { life, voiceSheet });
  setOwnChoice(s, true);
  startProfileRun(s);
  const run = sent.find(message => message["type"] === "society")!;
  assert.deepEqual(run["personalVoices"], [voiceSheet]);
  assert.deepEqual((run["agents"] as { id: string; life?: unknown }[]).map(a => a.life), [life, undefined, undefined]);
  vi.unstubAllGlobals();
});

test("the couple's neighbourhood falls ill and moves by its minds only while people decide for themselves", () => {
  const sent: Record<string, unknown>[] = [];
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("Worker", class extends EventTarget { postMessage(message: Record<string, unknown>) { sent.push(message); } terminate(): void {} });
  const couple = validateSociety(registryDocument("society/scene-covid-couple"));
  const run = (own: boolean): Record<string, unknown> => {
    const s = structuredClone(couple);
    setOwnChoice(s, own);
    startProfileRun(s);
    assert.equal(withSteeredAgents(s).liveSession?.agents?.length, own ? couple.people.length : undefined);
    return sent.filter((message) => message["type"] === "society").at(-1)!;
  };
  const off = run(false), on = run(true);
  assert.equal(off["contagion"], undefined);
  assert.deepEqual(on["contagion"], couple.contagion);
  const minds = (off["agents"] as { id: string; body: string; rules: string; parts?: unknown }[]);
  assert.ok(minds.every((mind) => mind.body === "mechanical" && mind.rules === "deterministic"));
  assert.deepEqual(minds.filter((mind) => mind.parts).map((mind) => mind.id), ["mara", "julian"]);
  vi.unstubAllGlobals();
});
