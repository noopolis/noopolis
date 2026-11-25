import { catalog } from "./catalog.js";
import { presets } from "./presets.js";
import { societyPresets, reusableProjects, templateType } from "./projects.js";
import { worldPackages } from "./simulation.js";
import { skinCatalog } from "./scene-kind.js";

export const categories = [
  ["societies", "Societies", "globe"],
  ["organizations", "Organizations", "org"],
  ["teams", "Teams", "people"],
  ["families", "Families", "home"],
  ["skins", "Visual skins", "layers"],
  ["simulation", "Simulation packages", "globe"],
  ["server", "MCP servers", "code"],
  ["toolset", "Toolsets", "layers"],
  ["bundle", "Tool bundles", "library"],
  ["personality", "Personalities", "person"],
  ["memory", "Starting memories", "memory"],
  ["projects", "My projects", "open"],
  ["saved", "Saved presets", "star"],
];
export function marketplaceCollections(data, s) {
  const assets = catalog(data);
  const collections = Object.fromEntries(categories.map(([id]) => [id, assets.filter((a) => a.kind === id)]));
  collections.societies = societyPresets;
  collections.organizations = presets.filter((preset) => preset.marketplaceSlug);
  collections.families = presets.filter(
    (preset) =>
      preset.teams.find((team) => team.id === preset.root)?.groupType === "Household" &&
      !preset.marketplaceSlug,
  );
  collections.teams = presets.filter(
    (preset) => templateType(preset) === "team" && !collections.families.includes(preset),
  );
  collections.projects = reusableProjects(data, s?.id);
  collections.saved = data.favourites;
  collections.skins = skinCatalog;
  collections.simulation = worldPackages;
  return collections;
}

const descriptions = {
  simulation: "Add variables and generators to a project’s Simfile.",
  skins: "Choose how to draw a project or one of its groups.",
  server: "Connect a running MCP service. Edit a starter’s endpoint to match your service.",
  toolset: "Choose the tools a group can use from one or more servers.",
  bundle: "Combine reusable toolsets for a role or a group.",
  memory: "Give an agent a starting MEMORY.md document.",
  personality: "Give an agent a reusable voice and working style.",
  societies: "Open a fresh, independent copy of a complete society.",
  projects: "Reuse projects saved in this browser.",
  saved: "Reuse the groups and societies you have saved.",
};
export function collectionIntro(tab, project) {
  return (
    descriptions[tab] ||
    (project ? "Add a ready-made group to your society." : "Start a project from a ready-made group.")
  );
}
