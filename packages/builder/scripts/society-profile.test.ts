import { describe, expect, it } from "vitest";
import { emptySociety, setAgentMind, type Person, type Society } from "@noopolis/model";
import { profilePresets } from "../src/simulation/catalog/index.ts";
import { profileRunAgents, startingMemoryOf } from "../src/workbench/shared/index.ts";
import { bodyPrompt, narratorSystem } from "./society-bodies.ts";

const person = (id: string, name: string): Person => ({ id, name, role: "Baker", portrait: -1, traits: [], story: "", goal: "", instructions: "", tools: [], teamIds: [] });
const library = {};

describe("a profile's Library voice and starting memory in a browser run", () => {
  it("offers distinct built-in voices and starting memories", () => {
    const voices = profilePresets(library, "personality");
    const memories = profilePresets(library, "memory");
    expect(voices.length).toBeGreaterThanOrEqual(8);
    expect(memories.length).toBeGreaterThanOrEqual(6);
    for (const list of [voices, memories]) {
      expect(new Set(list.map((preset) => preset.text)).size).toBe(list.length);
      for (const preset of list) expect(preset.text).not.toMatch(/\u2014/u);
    }
  });

  it("changes what the agent is told to sound like, in its own turns and in its narration", () => {
    const noir = profilePresets(library, "personality").find((preset) => preset.id === "noir-narrator");
    const reporter = profilePresets(library, "personality").find((preset) => preset.id === "field-reporter");
    if (!noir?.text || !reporter?.text) throw Error("The Library has no noir narrator or field reporter voice.");
    const project: Society = { ...emptySociety("Street"), people: [person("ada", "Ada"), person("bo", "Bo"), person("cy", "Cy")] };
    const [ada, bo, cy] = project.people as [Person, Person, Person];
    for (const agent of [ada, bo, cy]) setAgentMind(agent, { body: "llm", voice: true });
    ada.soul = noir.text;
    bo.soul = reporter.text;
    const [adaSpec, boSpec, cySpec] = profileRunAgents(project);
    if (!adaSpec || !boSpec || !cySpec) throw Error("Every agent with a mind runs.");
    const prompts = [adaSpec, boSpec, cySpec].map((spec) => bodyPrompt(spec, "local", ""));
    expect(prompts[0]).toContain(noir.text.trim());
    expect(prompts[1]).toContain(reporter.text.trim());
    expect(prompts[2]).not.toContain("voice");
    expect(new Set(prompts.map((prompt) => prompt.replace(/Ada|Bo|Cy/gu, ""))).size).toBe(3);
    expect(narratorSystem(adaSpec)).toContain("Narrate in this voice:\n" + noir.text.trim());
    expect(narratorSystem(cySpec)).not.toContain("Narrate in this voice");
  });

  it("hands each agent's starting memory to the run, and nothing for agents without one", () => {
    const memory = profilePresets(library, "memory").find((preset) => preset.id === "corner-shopkeeper");
    const project: Society = { ...emptySociety("Street"), people: [person("ada", "Ada"), person("bo", "Bo")] };
    project.people[0]!.seed = memory?.text;
    expect(startingMemoryOf(project)).toEqual({ ada: memory?.text });
  });
});
