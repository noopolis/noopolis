// The Add palette's entries: nodes, Library templates, tools, simulation packages and skins, grouped in tabs.
import { assetKinds, isAssetKind, type Society } from "@noopolis/model";
import { catalog, libraryKind, portableItems, projectKinds, projectTemplates, type LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { transportAction, worldPackages } from "../../simulation/world/index.ts";
import { count, iconPaths, type IconName } from "../../ui/index.ts";
import { skins } from "../../worlds/contract/index.ts";
import type { ViewState } from "../shared/index.ts";

export interface PaletteEntry {
  action: string;
  id: string;
  name: string;
  detail: string;
  symbol: IconName;
  // What dragging the entry onto the canvas carries: a new node, a preset, an asset or a skin.
  drag: string;
  society: Society | undefined;
  match: string;
}
export type PaletteSection = [name: string, entries: PaletteEntry[]];

const iconOr = (name: string | undefined, fallback: IconName): IconName =>
  name && Object.hasOwn(iconPaths, name) ? (name as IconName) : fallback;

function entry(action: string, id: string, name: string, detail: string, symbol: IconName, drag: string, search = "", society?: Society): PaletteEntry {
  return { action, id, name, detail, symbol, drag, society, match: [name, detail, search].join(" ").toLowerCase() };
}

// The palette rail groups sections by what they add; a tab with nothing to add is hidden.
export const paletteTabs: { id: string; name: string; icon: IconName; sections: string[] }[] = [
  { id: "basics", name: "Basics", icon: "plus", sections: ["Nodes"] },
  { id: "presets", name: "Presets", icon: "globe", sections: ["Societies", "Organizations", "Teams", "Families", "Agents"] },
  { id: "mine", name: "Mine", icon: "star", sections: ["My projects", "My library"] },
  { id: "tools", name: "Tools", icon: "code", sections: ["Infrastructure", "Profiles"] },
  { id: "simulation", name: "Simulation", icon: "clock", sections: ["Simulation packages"] },
  { id: "skins", name: "Skins", icon: "map", sections: ["Visual skins"] },
];

const kindTitles: Partial<Record<string, string>> = { society: "Societies", organization: "Organizations", team: "Teams" };
const kindOf = (type: string): { name: string; icon: string } | undefined =>
  type === "society" || type === "organization" || type === "team" ? projectKinds[type] : undefined;

export function paletteSections(data: LibraryWorkspace, s: Society, target: string): PaletteSection[] {
  const sections: Record<string, PaletteEntry[]> = {
    Nodes: [
      entry("new-person", target, "Agent", "Profile, prompts and runtime", "agent", "new", "person actor"),
      entry("new-team", target, "Group", "Team, organization, household or circle", "layers", "new"),
      entry("new-relation", "", "Relationship", "A directed tie between two members", "relation", "", "connection"),
    ],
    Societies: [],
    Organizations: [],
    Teams: [],
    Families: [],
    Agents: [],
    "My projects": [],
    "My library": [],
    Infrastructure: [],
    "Simulation packages": worldPackages.flatMap((item) => {
      const state = transportAction(s, item.id);
      if (state && "note" in state) return [];
      const remove = state?.action === "remove-world-package";
      return [entry(state?.action || "world-package", item.id, remove ? "Remove " + item.name : item.name,
        item.description, iconOr("icon" in item ? item.icon : undefined, "globe"), "")];
    }),
    Profiles: [],
    "Visual skins": skins.all.map((skin) => entry("apply-skin", skin.id, skin.name, skin.description, iconOr(skin.icon, "layers"), "skin-item")),
  };
  const add = (section: string | undefined, item: PaletteEntry): void => {
    if (section) sections[section]?.push(item);
  };
  for (const p of projectTemplates(data, s.id)) {
    const type = libraryKind(p), kind = kindOf(type);
    const family = p.teams.find((t) => t.id === p.root)?.groupType === "Household";
    const section = p.id.startsWith("project:")
      ? "My projects"
      : data.favourites.some((f) => f.id === p.id)
        ? "My library"
        : family
          ? "Families"
          : kindTitles[type];
    const detail = (family ? "Household" : kind?.name) + " · " + count(p.people.length, "agent");
    add(section, entry("use-template", p.id, p.name, detail, family ? "home" : iconOr(kind?.icon, "layers"), "preset",
      p.teams.find((t) => t.id === p.root)?.description || "", p.societyPreset));
  }
  const itemSymbols: Partial<Record<string, IconName>> = { organization: "org", society: "globe", family: "home", agent: "agent", team: "people" };
  for (const item of portableItems(data)) {
    const isAsset = isAssetKind(item.kind);
    const section = isAsset ? (["personality", "memory"].includes(item.kind ?? "") ? "Profiles" : "Infrastructure")
      : { ...kindTitles, family: "Families", agent: "Agents" }[item.kind ?? ""];
    const symbol = itemSymbols[item.kind ?? ""] || "layers";
    const detail = item.sourceName || (data.savedAgents.some((a) => a.id === item.id) ? "My library" : "Noopolis library");
    add(section, entry(isAsset ? "assign-asset" : "use-template", item.id, item.name, detail, symbol, isAsset ? "asset" : "preset", item.description));
  }
  const assetSymbols: Record<string, IconName> = { server: "code", toolset: "layers", bundle: "library", memory: "memory", personality: "person" };
  for (const a of catalog(data)) {
    const profile = ["memory", "personality"].includes(a.kind);
    add(profile ? "Profiles" : "Infrastructure", entry("assign-asset", a.id, a.name, isAssetKind(a.kind) ? assetKinds[a.kind] : "", iconOr(assetSymbols[a.kind], "layers"),
      "asset", a.description));
  }
  return Object.entries(sections).filter(([, items]) => items.length);
}

export interface PaletteOptions { assetTarget?: string | undefined }

export function togglePalette(name: string, id: string, options: PaletteOptions, ui: ViewState, app: ParentNode, render: () => void): void {
  ui.shelf = name === "group-palette" || !ui.shelf;
  ui.presetParent = name === "group-palette" ? id : ui.focus;
  ui.assetTarget = options.assetTarget;
  if (options.assetTarget) ui.paletteTab = "tools";
  render();
  app.querySelector<HTMLElement>(ui.shelf ? "#component-search" : ".add-wrap button")?.focus({ preventScroll: true });
}
