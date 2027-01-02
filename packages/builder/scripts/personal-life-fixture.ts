// Two people in one home, one of them with a private life. For tests only.
import { personalMemory } from "./personal-facts.ts";
import { lifeProfile } from "./personal-life-record.ts";
import { lifeOf } from "./personal-life-draft.ts";
import type { SavedLife } from "./personal-life-saved.ts";
import type { AgentMindSpec, WorldView } from "./society-bodies.ts";
import { createWorld, worldPlace } from "./society-world.ts";

const person = (id: string, other: string, goal: string): AgentMindSpec => ({ id, name: id, body: "mechanical", rules: "deterministic", home: "flat", voice: false,
  knows: [other], traits: ["warm"], ties: [{ other, type: "Is partnered with", strength: 5 }], goal });
/** Two people in one home. `together` puts both in the kitchen. */
export function societyFixture(goal: string, others = "Sort the buttons.", together = true, saved?: Partial<SavedLife>) {
  const a = person("Alex", "Sam", goal), b = person("Sam", "Alex", others), places = [worldPlace({ id: "flat", name: "Home", kind: "home" })], view: WorldView = { places, minute: 560, time: "09:20", tick: 0, simTimeSec: 33600, where: () => ({ moving: false, place: "flat" }) };
  const w = createWorld({ seed: "life", agents: [a, b], places, view, wake() {} });
  w.settle(new Map());
  w.of("Alex").spot = "kitchen";
  w.of("Sam").spot = together ? "kitchen" : "bedroom";
  const profile = lifeProfile(a, x => x), life = lifeOf(profile, saved && { form: "life-2", person: "Alex", by: "author", aims: [], ...saved }), memory = personalMemory(a, "life", true, undefined, { life, profile, household: new Set(["Sam"]), level: 2, home: "flat" });
  const facts = () => memory.observe(w, view, undefined);
  const later = (seconds: number) => { view.simTimeSec = (view.simTimeSec ?? 33600) + seconds; view.minute = Math.floor(view.simTimeSec / 60); w.clock(view.simTimeSec - 33600); };
  return { later, a, b, w, view, profile, life, memory, facts, own: () => facts().legal.filter(o => o.life) };
}
