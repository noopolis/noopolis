import { skins } from "../worlds/contract/index.ts";
import { assetKinds } from "@noopolis/model";
import { portableItems, catalog } from "../simulation/catalog/index.ts";
import { projectKinds, projectTemplates, libraryKind } from "../simulation/catalog/index.ts";
import { count } from "../ui/index.ts";
import { transportAction, worldPackages } from "../simulation/world/index.ts";

function entry(action, id, name, detail, symbol, drag, search = "", society) {
  return { action, id, name, detail, symbol, drag, society, match: [name, detail, search].join(" ").toLowerCase() };
}

// The palette rail groups sections by what they add; a tab with nothing to add is hidden.
export const paletteTabs = [
  { id: "basics", name: "Basics", icon: "plus", sections: ["Nodes"] },
  { id: "presets", name: "Presets", icon: "globe", sections: ["Societies", "Organizations", "Teams", "Families", "Agents"] },
  { id: "mine", name: "Mine", icon: "star", sections: ["My projects", "My library"] },
  { id: "tools", name: "Tools", icon: "code", sections: ["Infrastructure", "Profiles"] },
  { id: "simulation", name: "Simulation", icon: "clock", sections: ["Simulation packages"] },
  { id: "skins", name: "Skins", icon: "map", sections: ["Visual skins"] },
];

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
    Agents: [],
    "My projects": [],
    "My library": [],
    Infrastructure: [],
    "Simulation packages": worldPackages.flatMap(item => {
      const state = transportAction(s, item.id);
      if (state?.note) return [];
      const remove = state?.action === "remove-world-package";
      return [entry(state?.action || "world-package", item.id, remove ? "Remove " + item.name : item.name,
        item.description, item.icon || "globe")];
    }),
    Profiles: [],
    "Visual skins": skins.all.map((skin) =>
      entry("apply-skin", skin.id, skin.name, skin.description, skin.icon, "skin-item"),
    ),
  };
  const titles = { society: "Societies", organization: "Organizations", team: "Teams" };
  for (const p of projectTemplates(data, s.id)) {
    const type = libraryKind(p);
    const family = p.teams.find((t) => t.id === p.root)?.groupType === "Household";
    const section = p.id.startsWith("project:")
      ? "My projects"
      : data.favourites.some((f) => f.id === p.id)
        ? "My library"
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
  for (const item of portableItems(data)) {
    const isAsset = Object.hasOwn(assetKinds, item.kind);
    const section = isAsset ? (["personality", "memory"].includes(item.kind) ? "Profiles" : "Infrastructure")
      : { ...titles, family: "Families", agent: "Agents" }[item.kind];
    const symbol = { organization: "org", society: "globe", family: "home", agent: "agent", team: "people" }[item.kind] || "layers";
    const detail = item.sourceName || (data.savedAgents?.some(a => a.id === item.id) ? "My library" : "Noopolis library");
    sections[section].push(entry(isAsset ? "assign-asset" : "use-template", item.id, item.name, detail,
      symbol, isAsset ? "asset" : "preset", item.description));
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

export function togglePalette(name, id, options, ui, app, render) {
  ui.shelf = name === "group-palette" || !ui.shelf;
  ui.presetParent = name === "group-palette" ? id : ui.focus;
  ui.assetTarget = options.assetTarget;
  if (options.assetTarget) ui.paletteTab = "tools";
  render();
  app.querySelector(ui.shelf ? "#component-search" : ".add-wrap button")?.focus({ preventScroll: true });
}
