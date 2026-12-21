// Who decides for a person. In a simulation every person is a mechanical body by default: the world's own routine,
// or seeded rules, with no model and nothing to deploy. Promoting one to an LLM agent gives it a runtime (Daimon
// unless one is picked), and only then does it export as a Spawnfile agent. An organization without a world has no
// bodies to run: its members are agents.
import { DEFAULT_RUNTIME } from "./agent-execution.ts";
import type { MindPart } from "./inner-mind.ts";
import type { Person, Society } from "./schema.ts";

export type AgentBody = "mechanical" | "llm";
export type AgentRules = "deterministic" | "stochastic";

/** A person's mind as the project stores it. Defaults are left out: mechanical, deterministic, no narrator voice,
 * one voice with no inner parts. */
export interface AgentMindSettings { body?: AgentBody; rules?: AgentRules; voice?: boolean; parts?: MindPart[]; model?: string }

/** A project that runs people in a world. Organizations and teams are agent graphs with no world. */
export const isSimulation = (society: Pick<Society, "projectType">): boolean =>
  society.projectType === undefined || society.projectType === "society";

/** Whether a project's people show robot faces: an organization's agents do when the page asks for robots; a
 *  simulation's people are people and never do. */
export const robotFacesIn = (society: Pick<Society, "projectType"> | null | undefined, robots: boolean): boolean =>
  robots && !(society && isSimulation(society));

export function agentBody(society: Pick<Society, "projectType">, person: Pick<Person, "mind">): AgentBody {
  return isSimulation(society) ? person.mind?.body ?? "mechanical" : "llm";
}

export const isLlmAgent = (society: Pick<Society, "projectType">, person: Pick<Person, "mind">): boolean =>
  agentBody(society, person) === "llm";

function setMind(person: Person, next: AgentMindSettings): void {
  const merged = { ...person.mind, ...next };
  const mind: AgentMindSettings = {
    ...(merged.body === "llm" ? { body: "llm" as const } : {}),
    ...(merged.rules === "stochastic" ? { rules: "stochastic" as const } : {}),
    ...(merged.voice ? { voice: true } : {}),
    ...(merged.parts?.length ? { parts: merged.parts, ...(merged.model ? { model: merged.model } : {}) } : {}),
  };
  if (Object.keys(mind).length) person.mind = mind;
  else delete person.mind;
}

/** Sets a person's mind. A mechanical body has no runtime, model or memory to keep. */
export function setAgentMind(person: Person, next: AgentMindSettings): void {
  setMind(person, next);
  if (person.mind?.body === "llm") person.runtime ??= DEFAULT_RUNTIME;
  else {
    delete person.runtime;
    delete person.execution;
    delete person.memory;
  }
}

/** Saved simulations from before bodies were stored, catalog residents included, open with every person mechanical. */
export function settleBodies(society: Society): void {
  if (!isSimulation(society)) return;
  for (const person of society.people) if (person.mind?.body !== "llm") setAgentMind(person, {});
}
