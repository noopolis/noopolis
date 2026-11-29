import { teamFields } from "../core/index.js";
import { captureTemplate } from "./templates.js";

// Spawnfile's jungian-daimon-org example as Noopolis teams. Each self is one
// agent team: archetypes work in their own compartment and meet in the inner
// council; the representative is the persona, the only voice heard outside.
const archetypes = [
  ["shadow", "Shadow", "coral", "Names what could block the outer plan or create risk, in one grounded sentence."],
  ["animus", "Animus", "blue", "Argues for action, tradeoffs and concrete risk, in one short grounded sentence."],
];

function mind(id, name, color) {
  const root = { ...teamFields(id + "-mind", name, null, color), groupType: "Mind", sceneRenderer: "mind",
    description: name + "'s self: inner archetypes advise in council, and the persona gives the final public voice." };
  const room = (key, label, tint, description) => ({ ...teamFields(id + "-" + key, label, root.id, tint), description });
  const council = room("council", "Inner council", "green",
    "The " + id + "-council room, where the persona asks each archetype for one grounded point.");
  const persona = room("persona", "Persona", "gold", "The face. Only the representative speaks on the public commons room.");
  const compartments = archetypes.map(([key, label, tint, task]) => room(key, label, tint, task));
  // As in the Spawnfile team, the self is hierarchical and the persona leads it.
  Object.assign(root, { mode: "hierarchical", leadId: persona.id });
  const people = [
    ...archetypes.map(([key, label, , task], i) => ({
      id: id + "-" + key + "-agent", name: name + " " + label, role: label + " archetype",
      teamIds: [compartments[i].id, council.id], tools: [], traits: [],
      story: name + "'s " + label.toLowerCase() + " archetype.", goal: task,
      instructions: "Answer the persona in " + id + "-council with one grounded sentence. Never speak on the public commons.",
    })),
    {
      id: id + "-representative", name, role: "Persona", teamIds: [persona.id, council.id], tools: [], traits: [],
      story: name + "'s representative, the outer mask.",
      goal: "Give one public answer after hearing every archetype.",
      instructions: "Ask the inner council for one point from each archetype, then answer on the commons room.",
    },
  ];
  const representative = people.at(-1);
  const relations = people.slice(0, -1).map((person, i) => ({
    id: id + "-consults-" + i, from: representative.id, to: person.id, type: "Consults",
    note: "The persona hears this archetype before speaking.",
  }));
  return captureTemplate({ id: "mind-library", teams: [root, ...compartments, council, persona], people, relations },
    root, "preset-" + id + "-mind");
}

export const mindPresets = [mind("luna", "Luna", "blue"), mind("selene", "Selene", "coral")];
