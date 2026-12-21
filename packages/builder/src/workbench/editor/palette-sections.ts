// The Add palette's entries: nodes, Library templates, tools, simulation packages and worlds (world presets first,
// then layouts and skins on their own), grouped in tabs.
import { assetKinds, civicPlaceKindIds, civicPlaces, isAssetKind, type LibraryDefinition, type PlaceDressings, type Society } from "@noopolis/model";
import { catalog, categoryHelp, libraryKind, portableItems, projectKinds, projectTemplates, type LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { transportAction, worldPackages } from "../../simulation/world/index.ts";
import { count, iconPaths, type IconName } from "@noopolis/ui";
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
  // What the action is asked for beyond its id: the type of a new group ("type/Household").
  target?: string | undefined;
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

// The palette rail groups sections by what they add; a tab with nothing to add is hidden. Its names are the Library's
// (categories), and each says in a line what it holds.
export const paletteTabs: { id: string; name: string; icon: IconName; sections: string[]; help: string }[] = [
  { id: "basics", name: "Start here", icon: "plus", sections: ["Next step", "Ready-made", "Building blocks"],
    help: "The next step for this world, then the parts every design is made of." },
  { id: "places", name: "Places", icon: "home", sections: ["Civic places"], help: "Schools, clinics, parks and other places the city runs." },
  { id: "government", name: "Rules", icon: "document", sections: ["Government and rules"],
    help: "A mayor and council in the town hall, and the rules the city keeps: quiet hours, closing times, rules in words." },
  { id: "agents", name: "Agents", icon: "agent", sections: ["Agents"], help: categoryHelp["agents"] ?? "" },
  { id: "teams", name: "Teams", icon: "team", sections: ["Teams"], help: categoryHelp["teams"] ?? "" },
  { id: "families", name: "Families", icon: "people", sections: ["Families"], help: categoryHelp["families"] ?? "" },
  { id: "organizations", name: "Organizations", icon: "org", sections: ["Organizations"], help: categoryHelp["organizations"] ?? "" },
  { id: "societies", name: "Societies", icon: "globe", sections: ["Societies"], help: categoryHelp["societies"] ?? "" },
  { id: "mine", name: "Mine", icon: "star", sections: ["My projects", "My library"], help: "Your own projects and what you saved to My library." },
  { id: "tools", name: "Tools", icon: "code", sections: ["Tools", "Bundles"], help: "Servers, toolsets and bundles of things to use that agents and places can be given." },
  { id: "minds", name: "Voice and memory", icon: "memory", sections: ["Voices", "Starting memories"],
    help: "How an agent speaks, and what it already knows on its first wake." },
  { id: "simulation", name: "World systems", icon: "clock", sections: ["World systems"], help: categoryHelp["simulation"] ?? "" },
  { id: "skins", name: "Worlds", icon: "map", sections: ["Worlds"], help: categoryHelp["skins"] ?? "" },
];

// The next useful step for a design, as big first choices: a home and a workplace for a world with neither, then what
// it lacks; an organization grows by teams.
function nextSteps(s: Society, target: string): PaletteEntry[] {
  const groups = s.teams.filter((team) => team.id !== s.rootGroupId), has = (type: string): boolean => groups.some((team) => team.groupType === type);
  const group = (type: string, name: string, detail: string, art: EntryArt): PaletteEntry =>
    ({ ...entry("new-team", target, name, detail, type === "Household" ? "home" : "layers", "", type.toLowerCase(), art), target: "type/" + type });
  const home = group("Household", has("Household") ? "Add another household" : "Start with a household", "A home and the people who live in it",
    landmark("house", "coral"));
  const work = group("Organization", has("Organization") ? "Add another workplace" : "Add a company", "A shop, office or cafe where people spend their day",
    landmark("office", "blue"));
  if (s.projectType && s.projectType !== "society")
    return [group("Team", "Add a team", "People who work side by side on shared tasks", landmark("team", "green"))];
  if (!has("Household") && !has("Organization")) return [home, work];
  if (!has("Organization")) return [work, home];
  if (!has("Household")) return [home, work];
  return [group("Circle", "Add a circle", "Friends and neighbours who meet up now and then", landmark("team", "gold")), home, work];
}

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

// Government and rules open their panel, at a starting point; the words people search for them by come along.
const governmentEntries: PaletteEntry[] = [
  ["start", "Government and rules", "The town hall, who governs there and the rulebook", "politics law laws rulebook bylaw ordinance policy regulation"],
  ["seat", "Mayor and council", "Seat people from the city in the town hall", "mayor council councillor alderman government town hall city hall stadhuis"],
  ["quiet", "Quiet hours", "A rule: everyone home between two times", "rule law curfew quiet noise night home"],
  ["closing", "Closing time", "A rule: a place shuts on chosen days and hours", "rule law close closed closing opening hours sunday market park shop"],
  ["words", "Rule in words", "Any rule, written out in plain words", "rule law custom write"],
].map(([id = "", name = "", detail = "", search = ""]) => entry("government", id, name, detail, "document", "", "rule rules law government " + search));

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
    "Next step": nextSteps(s, target),
    "Ready-made": [],
    "Building blocks": [
      entry("new-person", target, "Agent", "A person with a profile, a day and a mind", "agent", "new", "person actor", model({ kind: "robot", id: "palette-agent" })),
      entry("new-team", target, "Group", "Team, organization, household or circle", "layers", "new", "", landmark("team", "green")),
      entry("new-relation", "", "Relationship", "A directed tie between two members", "relation", "", "connection",
        model({ kind: "pair", ids: ["palette-agent", "palette-peer"] })),
      entry("government", "", "Government", "Roles, rules and the council in the city hall", "bank", "",
        "mayor council city hall rulebook rules laws roles ceo manager boss"),
    ],
    Societies: [],
    Organizations: [],
    Teams: [],
    Families: [],
    Agents: [],
    "My projects": [],
    "My library": [],
    Tools: [],
    Bundles: [],
    "Civic places": civicPlaceEntries(skin.places),
    "Government and rules": governmentEntries,
    "World systems": worldPackages.flatMap((item) => {
      const state = transportAction(s, item.id);
      if (state && "note" in state) return [];
      const remove = state?.action === "remove-world-package";
      const vehicle = vehicles[item.id];
      const art: EntryArt = item.id === "weather" || item.id === "daylight" ? { kind: "sky", sky: item.id }
        : vehicle ? model({ kind: "vehicle", mode: vehicle, architecture: skin.artSet }) : { kind: "icon" };
      return [entry(state?.action || "world-package", item.id, remove ? "Remove " + item.name : item.name,
        item.description, iconOr("icon" in item ? item.icon : undefined, "globe"), "", "", art)];
    }),
    Voices: [],
    "Starting memories": [],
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
    const section = isAsset ? assetSection(item.kind ?? "") : { ...kindTitles, family: "Families", agent: "Agents" }[item.kind ?? ""];
    const symbol = itemSymbols[item.kind ?? ""] || "layers";
    // An agent reads by its role; the rest by where they come from.
    const role = item.definition && "agent" in item.definition ? item.definition.agent.role : "";
    const detail = role || item.sourceName || (data.savedAgents.some((a) => a.id === item.id) ? "My library" : "Noopolis library");
    const art: EntryArt = isAsset ? { kind: "icon" } : item.kind === "agent" ? model(agentArt(item.id, item.definition ?? item.cached))
      : landmark(landmarks[item.kind ?? ""] ?? "team");
    add(section, entry(isAsset ? "assign-asset" : "use-template", item.id, item.name, detail, symbol, isAsset ? "asset" : "preset", item.description, art));
  }
  const assetSymbols: Record<string, IconName> = { server: "code", toolset: "layers", bundle: "library", memory: "memory", personality: "person" };
  for (const a of catalog(data)) {
    add(assetSection(a.kind), entry("assign-asset", a.id, a.name, isAssetKind(a.kind) ? assetKinds[a.kind] : "", iconOr(assetSymbols[a.kind], "layers"),
      "asset", a.description));
  }
  // A world with nobody in it also offers a few ready-made households and workplaces.
  if (!s.people.length) sections["Ready-made"] = [...(sections["Families"] ?? []).slice(0, 2), ...(sections["Organizations"] ?? []).slice(0, 2)];
  return Object.entries(sections).filter(([, items]) => items.length);
}

// Where a Library asset is listed: voices and starting memories apart from the tools.
const assetSection = (kind: string): string =>
  kind === "personality" ? "Voices" : kind === "memory" ? "Starting memories" : kind === "bundle" ? "Bundles" : "Tools";

export interface PaletteOptions { assetTarget?: string | undefined }

export function togglePalette(name: string, id: string, options: PaletteOptions, ui: ViewState, app: ParentNode, render: () => void): void {
  ui.shelf = name === "group-palette" || !ui.shelf;
  ui.presetParent = name === "group-palette" ? id : ui.focus;
  ui.assetTarget = options.assetTarget;
  if (options.assetTarget) ui.paletteTab = "tools";
  render();
  app.querySelector<HTMLElement>(ui.shelf ? "#component-search" : ".add-wrap button")?.focus({ preventScroll: true });
}
