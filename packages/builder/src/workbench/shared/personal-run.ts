// People who decide for themselves: every named person chooses their own next act from what they know, without a model.
import type { Society } from "@noopolis/model";

/** The same society with every mind a full body of its own, as `--llm-agents all` makes it on the command line. */
export const withOwnChoice = (project: Society): Society => ({ ...project,
  people: project.people.map((person) => (person.mind ? { ...person, mind: { ...person.mind, body: "llm" as const } } : person)) });

/** People notice and choose each second, so the world steps by the second too. */
export const OWN_CHOICE_STEP_SECONDS = 1;

/** The run's mind settings: the same as `--personal-choice plain --personal-expression personal`. */
export const ownChoiceMinds = { preset: "deep", psyche: "jungian", deliberation: "adaptive", personal: { mode: "plain", expression: "personal" } } as const;
