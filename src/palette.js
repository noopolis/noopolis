import { catalog, assetKinds } from "./catalog.js";
import { projectKinds, projectTemplates, templateType } from "./projects.js";
import { count } from "./elements.js";
import { worldPackages } from "./simulation.js";
import { skinCatalog } from "./scene-kind.js";

function entry(action, id, name, detail, symbol, drag, search = "", society) {
  return { action, id, name, detail, symbol, drag, society, match: [name, detail, search].join(" ").toLowerCase() };
}

export function paletteSections(data, s, target) {
  const sections = {
    Nodes: [
      entry("new-person", target, "Agent", "Profile, prompts and runtime", "agent", "new", "person actor"),
      entry("new-team", target, "Group", "Team, organization, household or circle", "layers", "new"),
      entry(
        "new-relation",
        "",
        "Relationship",
        "A directed tie between two members",
        "relation",
        "",
        "connection",
      ),
    ],
    Societies: [],
    Organizations: [],
    Teams: [],
    Families: [],
    "My projects": [],
    "Saved presets": [],
    Infrastructure: [],
    "Simulation packages": worldPackages.map((item) => entry("world-package", item.id, item.name, item.description, "globe")),
    Profiles: [],
    "Visual skins": skinCatalog.map((skin) =>
      entry("apply-skin", skin.id, skin.name, skin.description, skin.icon, "skin-item"),
    ),
  };
  const titles = { society: "Societies", organization: "Organizations", team: "Teams" };
  for (const p of projectTemplates(data, s.id)) {
    const type = templateType(p);
    const family = p.teams.find((t) => t.id === p.root)?.groupType === "Household";
    const section = p.id.startsWith("project:")
      ? "My projects"
      : data.favourites.some((f) => f.id === p.id)
        ? "Saved presets"
        : family
          ? "Families"
          : titles[type];
    const detail = (family ? "Household" : projectKinds[type].name) + " · " + count(p.people.length, "agent");
    sections[section].push(
      entry(
        "use-template",
        p.id,
        p.name,
        detail,
        family ? "home" : projectKinds[type].icon,
        "preset",
        p.teams.find((t) => t.id === p.root)?.description || "",
        p.societyPreset,
      ),
    );
  }
  for (const a of catalog(data)) {
    const profile = ["memory", "personality"].includes(a.kind);
    sections[profile ? "Profiles" : "Infrastructure"].push(
      entry(
        "assign-asset",
        a.id,
        a.name,
        assetKinds[a.kind],
        { server: "code", toolset: "layers", bundle: "library", memory: "memory", personality: "person" }[a.kind],
        "asset",
        a.description,
      ),
    );
  }
  return Object.entries(sections).filter(([, items]) => items.length);
}
