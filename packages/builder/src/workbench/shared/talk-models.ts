// The model each talking person speaks on, and whether it is tiny. A model under a billion weights, such as a
// browser's SmolLM2 135M, talks nonsense in a scene, so before the first play the clock offers a bigger one.
import { agentBody, innerParts, setAgentModel, setInnerModel, type Person, type Society } from "@noopolis/model";
import { agentRunModel, configuredModels, readProviders, runModel, splitRef, type ConfiguredModel, type ProvidersState, type RunModel } from "./model-providers.ts";
import { innerRunModel, ownRunModel, runsInWorld } from "./society-minds.ts";

/** Below this many weights a model is tiny. */
export const TINY = 1e9;

/** The weights a model id names ("SmolLM2-135M", "Qwen2.5-0.5B", "qwen3:4b"), or undefined when it names none. */
export function modelWeights(id: string): number | undefined {
  const found = /(?:^|[^a-z0-9.])(\d+(?:\.\d+)?)([mb])(?![a-z])/i.exec(id);
  return found ? Number(found[1]) * (found[2]?.toLowerCase() === "b" ? 1e9 : 1e6) : undefined;
}

export const isTiny = (id: string): boolean => (modelWeights(id) ?? Infinity) < TINY;

/** The model a person talks on: an inner mind's, an LLM body's own, or for a narrator voice the first chat model. */
function talkModel(project: Society, person: Person, state: ProvidersState): RunModel | null {
  if (!person.mind) return null;
  if (innerParts(person).length) return innerRunModel(project, person, state);
  if (agentBody(project, person) === "llm") return ownRunModel(person, state);
  return person.mind.voice ? agentRunModel(undefined, "", state) : null;
}

/** The people with a voice or an inner mind who stay quiet because no model they would talk on is set up here. */
export const quietTalkers = (project: Society, state: ProvidersState = readProviders()): Person[] =>
  project.people.filter(runsInWorld(project)).filter((person) => (person.mind?.voice || innerParts(person).length || agentBody(project, person) === "llm")
    && !talkModel(project, person, state));

/** The people who would talk on a tiny model, the tiny model, and the bigger chat models set up here. */
export function tinyTalk(project: Society, state: ProvidersState = readProviders()): { people: Person[]; tiny: string; bigger: ConfiguredModel[] } | null {
  const people: Person[] = [];
  let tiny = "";
  for (const person of project.people.filter(runsInWorld(project))) {
    const run = talkModel(project, person, state);
    if (run && isTiny(run.model)) { people.push(person); tiny ||= run.model; }
  }
  if (!people.length) return null;
  const bigger = configuredModels("chat", state).filter((model) => !isTiny(model.model.id) && runModel(model.ref, state));
  return { people, tiny, bigger };
}

/** Sets `ref` as the model of each person who talked on a tiny one: an inner mind's, or an LLM body's own. A narrator
 * voice follows the first chat model, so `preferChatModel` moves the pick to the front. */
export function talkOn(project: Society, people: readonly Person[], ref: string): void {
  const ids = new Set(people.map((person) => person.id));
  const { provider, model } = splitRef(ref);
  for (const person of project.people) {
    if (!ids.has(person.id)) continue;
    if (innerParts(person).length && agentBody(project, person) !== "llm") setInnerModel(person, ref);
    else if (agentBody(project, person) === "llm") setAgentModel(person, { provider, name: model });
  }
}

/** The providers with `ref` first, so it becomes the first chat model: the one narrator voices speak on. */
export function preferChatModel(state: ProvidersState, ref: string): ProvidersState {
  const { provider, model } = splitRef(ref);
  const chosen = state.providers.find((entry) => entry.id === provider);
  if (!chosen) return state;
  const models = [...chosen.models.filter((entry) => entry.id === model), ...chosen.models.filter((entry) => entry.id !== model)];
  return { ...state, providers: [{ ...chosen, models }, ...state.providers.filter((entry) => entry !== chosen)] };
}
