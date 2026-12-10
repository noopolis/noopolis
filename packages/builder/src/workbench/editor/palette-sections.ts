// The Add palette's entries: nodes, Library templates, tools, simulation packages and worlds (world presets first,
// then layouts and skins on their own), grouped in tabs.
import { assetKinds, civicPlaceKindIds, civicPlaces, isAssetKind, type LibraryDefinition, type PlaceDressings, type Society } from "@noopolis/model";
import { catalog, libraryKind, portableItems, projectKinds, projectTemplates, type LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { transportAction, worldPackages } from "../../simulation/world/index.ts";
import { count, iconPaths, type IconName } from "../../ui/index.ts";
import { blueprints, skins } from "../../worlds/contract/index.ts";
import type { ModelArt } from "../../worlds/manifest.ts";
import type { ViewState } from "../shared/index.ts";

// The picture an entry shows: a world model, a sky illustration, a drawn world, a skin preview or an icon.
export type EntryArt =
  | { kind: "model"; model: ModelArt }
  | { kind: "sky"; sky: "weather" | "daylight" }
  | { kind: "world"; society: Society; skin: string }
  // A skin's example; a world preset shows its skin on its layout.
  | { kind: "skin"; skin?: string; layout?: string }
  | { kind: "icon" };

export interface PaletteEntry {
  action: string;
  id: string;
  name: string;
  detail: string;
  symbol: IconName;
  // What dragging the entry onto the canvas carries: a new node, a preset, an asset or a skin.
  drag: string;
  art: EntryArt;
  match: string;
}
export type PaletteSection = [name: string, entries: PaletteEntry[]];

const iconOr = (name: string | undefined, fallback: IconName): IconName =>
  name && Object.hasOwn(iconPaths, name) ? (name as IconName) : fallback;

function entry(action: string, id: string, name: string, detail: string, symbol: IconName, drag: string, search = "",
  art: EntryArt = { kind: "icon" }): PaletteEntry {
  return { action, id, name, detail, symbol, drag, art, match: [name, detail, search].join(" ").toLowerCase() };
}
const model = (art: ModelArt): EntryArt => ({ kind: "model", model: art });
const landmark = (name: string, color?: string): EntryArt => model({ kind: "landmark", model: name, color });
// The landmark the hierarchy view draws for each kind of preset.
const landmarks: Partial<Record<string, string>> = { society: "society", organization: "office", team: "team", family: "house" };
const vehicles: Partial<Record<string, string>> = { "bus-service": "bus", "rail-service": "train", "personal-transport": "bicycle" };

// The palette rail groups sections by what they add; a tab with nothing to add is hidden.
export const paletteTabs: { id: string; name: string; icon: IconName; sections: string[] }[] = [
  { id: "basics", name: "Basics", icon: "plus", sections: ["Nodes"] },
  { id: "places", name: "Places", icon: "home", sections: ["Civic places"] },
  { id: "agents", name: "Agents", icon: "agent", sections: ["Agents"] },
  { id: "teams", name: "Teams", icon: "team", sections: ["Teams"] },
  { id: "families", name: "Families", icon: "people", sections: ["Families"] },
  { id: "organizations", name: "Orgs", icon: "org", sections: ["Organizations"] },
  { id: "societies", name: "Societies", icon: "globe", sections: ["Societies"] },
  { id: "mine", name: "Mine", icon: "star", sections: ["My projects", "My library"] },
  { id: "tools", name: "Tools", icon: "code", sections: ["Infrastructure", "Profiles"] },
  { id: "simulation", name: "Simulation", icon: "clock", sections: ["Simulation packages"] },
  { id: "skins", name: "Worlds", icon: "map", sections: ["Worlds"] },
];

// The civic places, named and pictured in the project's skin; a skin that dresses none shows the city's.
function civicPlaceEntries(dressed: PlaceDressings): PaletteEntry[] {
  const fallback = skins.get("city")?.places ?? {};
  return civicPlaceKindIds.map((kind) => {
    const { label, hours, staff, visitors } = civicPlaces[kind], dressing = dressed[kind] ?? fallback[kind];
    const art: EntryArt = dressing ? model({ kind: "place", model: dressing.model }) : { kind: "icon" };
    return entry("add-place", kind, dressing?.name ?? label, "Open " + hours.join(" to ") + " · " + staff, "home", "",
      [label, visitors].join(" "), art);
  });
}

// An agent preset shows the body it wears in a world; without a look of its own that is its robot.
function agentArt(id: string, definition: LibraryDefinition | undefined): ModelArt {
  const look = definition && "agent" in definition ? definition.agent.bodyLook : undefined;
  return look && look !== "robot" ? { kind: "look", look, id } : { kind: "robot", id };
}

const kindTitles: Partial<Record<string, string>> = { society: "Societies", organization: "Organizations", team: "Teams" };
const kindOf = (type: string): { name: string; icon: string } | undefined =>
  type === "society" || type === "organization" || type === "team" ? projectKinds[type] : undefined;

export function paletteSections(data: LibraryWorkspace, s: Society, target: string): PaletteSection[] {
  const skin = skins.resolve(s);
  const sections: Record<string, PaletteEntry[]> = {
    Nodes: [
      entry("new-person", target, "Agent", "Profile, prompts and runtime", "agent", "new", "person actor", model({ kind: "robot", id: "palette-agent" })),
      entry("new-team", target, "Group", "Team, organization, household or circle", "layers", "new", "", landmark("team", "green")),
      entry("new-relation", "", "Relationship", "A directed tie between two members", "relation", "", "connection",
        model({ kind: "pair", ids: ["palette-agent", "palette-peer"] })),
    ],
    Societies: [],
    Organizations: [],
    Teams: [],
    Families: [],
    Agents: [],
    "My projects": [],
    "My library": [],
    Infrastructure: [],
    "Civic places": civicPlaceEntries(skin.places),
    "Simulation packages": worldPackages.flatMap((item) => {
      const state = transportAction(s, item.id);
      if (state && "note" in state) return [];
      const remove = state?.action === "remove-world-package";
      const vehicle = vehicles[item.id];
      const art: EntryArt = item.id === "weather" || item.id === "daylight" ? { kind: "sky", sky: item.id }
        : vehicle ? model({ kind: "vehicle", mode: vehicle, architecture: skin.artSet }) : { kind: "icon" };
      return [entry(state?.action || "world-package", item.id, remove ? "Remove " + item.name : item.name,
        item.description, iconOr("icon" in item ? item.icon : undefined, "globe"), "", "", art)];
    }),
    Profiles: [],
    // One clean Worlds list: city worlds apply layout, looks, and transport together; non-street views switch view.
    Worlds: [
      ...blueprints.all.map((each) => entry("apply-blueprint", each.id, each.name, each.description, "globe", "skin-item",
        "", { kind: "skin", skin: each.skin, layout: each.layout })),
      ...skins.all.filter((each) => !blueprints.get(each.id)).map((each) => entry("apply-skin", each.id, each.name,
        each.description, iconOr(each.icon, "layers"), "skin-item", "", { kind: "skin" })),
    ],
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
    const root = p.teams.find((t) => t.id === p.root);
    const world = p.societyPreset;
    const art: EntryArt = world ? { kind: "world", society: world, skin: skins.resolve(world).id }
      : landmark(landmarks[family ? "family" : type] ?? "team", root?.color);
    add(section, entry("use-template", p.id, p.name, detail, family ? "home" : iconOr(kind?.icon, "layers"), "preset",
      root?.description || "", art));
  }
  const itemSymbols: Partial<Record<string, IconName>> = { organization: "org", society: "globe", family: "home", agent: "agent", team: "people" };
  for (const item of portableItems(data)) {
    const isAsset = isAssetKind(item.kind);
    const section = isAsset ? (["personality", "memory"].includes(item.kind ?? "") ? "Profiles" : "Infrastructure")
      : { ...kindTitles, family: "Families", agent: "Agents" }[item.kind ?? ""];
    const symbol = itemSymbols[item.kind ?? ""] || "layers";
    const detail = item.sourceName || (data.savedAgents.some((a) => a.id === item.id) ? "My library" : "Noopolis library");
    const art: EntryArt = isAsset ? { kind: "icon" } : item.kind === "agent" ? model(agentArt(item.id, item.definition ?? item.cached))
      : landmark(landmarks[item.kind ?? ""] ?? "team");
    add(section, entry(isAsset ? "assign-asset" : "use-template", item.id, item.name, detail, symbol, isAsset ? "asset" : "preset", item.description, art));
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
