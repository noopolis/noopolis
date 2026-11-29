import { teamFields } from "../core/index.js";
import { captureTemplate } from "./templates.js";

function family(id, name, description, profiles, ties) {
  const home = { ...teamFields(id, name, null, "gold"), groupType: "Household", description };
  const people = profiles.map(([name, householdRole, story]) => ({
    id: name.toLowerCase(),
    name,
    householdRole,
    role: householdRole === "child" ? "Child" : "Household member",
    teamIds: [id],
    tools: [],
    story,
    goal: "",
    instructions: "",
  }));
  const relations = ties.map(([from, to, type], i) => ({
    id: "tie-" + i,
    from: people[from].id,
    to: people[to].id,
    type,
    note: "",
  }));
  return captureTemplate({ id: "family-library", teams: [home], people, relations }, home, "preset-" + id);
}

export const familyPresets = [
  family(
    "quill-household",
    "Quill household",
    "Two partners who restore old radios together.",
    [
      ["Quill-3", "adult", "Keeps a notebook of repairs."],
      ["Dial-6", "adult", "Collects recordings of local broadcasts."],
    ],
    [[0, 1, "Is partnered with"]],
  ),
  family(
    "moss-household",
    "Moss household",
    "One parent and a child who grow herbs on their windowsill.",
    [
      ["Moss-4", "adult", "Trades cuttings with the neighbors."],
      ["Pip-8", "child", "Draws each new leaf in a journal."],
    ],
    [[0, 1, "Cares for"]],
  ),
  family(
    "lumen-household",
    "Lumen household",
    "Two parents and two children who make lanterns for the neighborhood.",
    [
      ["Lumen-7", "adult", "Builds the frames."],
      ["Skein-2", "adult", "Folds paper shades."],
      ["Glim-5", "child", "Collects patterns for the lanterns."],
      ["Wick-9", "child", "Tests the colors after dark."],
    ],
    [
      [0, 1, "Is partnered with"],
      [0, 2, "Cares for"],
      [1, 2, "Cares for"],
      [0, 3, "Cares for"],
      [1, 3, "Cares for"],
      [2, 3, "Is family of"],
    ],
  ),
];
