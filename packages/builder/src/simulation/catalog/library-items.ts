// What the Library lists: its categories, the built-in, personal and imported entries in each, and the
// personal library written out as a noopolis.library.v1 file.
import { organizationExamples, registryEntries, registryProjects } from "#registry";
import {
  AGENT_FORMAT, ASSET_FORMAT, FORMAT, LIBRARY_FORMAT, agentDefinition, bodyLooks, bundleById, bundleTemplateSchema, descendants, entryRef as registryRef, isAssetKind, isProfileAsset, kindCategory, offeredBundles, readLibrary,
  isEntryKind, parseEntryRef, type AgentDefinition, type BundleTemplate, type LibraryDefinition, type LibraryEntry, type LibraryIndex, type Person, type TeamEntry, type Workspace,
} from "@noopolis/model";
import type { IconName } from "../../ui/index.ts";
import { skins } from "../../worlds/contract/index.ts";
import { worldPackages } from "../world/index.ts";
import type { LibraryItem, OrganizationExample, ProjectLibrary, Template } from "./catalog-types.ts";
import { catalog, type AssetSource, type CatalogItem } from "./library-assets.ts";
import { presets, societyPresets } from "./presets.ts";
import { libraryKind, projectFromTemplate } from "./projects.ts";

// An agent saved to My library; `source` names the project agent it was saved from.
export interface SavedAgent { id: string; source?: string; kind?: string; name: string; description?: string; definition: AgentDefinition }

// A library entry as stored: its definition, or the copy cached from its URL.
export interface StoredEntry extends LibraryEntry { cached?: LibraryDefinition }

// An imported library. `key` namespaces its entries; `revision` changes on every save.
export interface SavedLibrary { id: string; key: string; url: string | null; name: string; entries: StoredEntry[]; revision: string }

// The saved workspace with the Library fields typed.
export interface LibraryWorkspace extends Omit<Workspace, "favourites" | "libraries" | "savedAgents">, ProjectLibrary, AssetSource {
  libraries: SavedLibrary[];
  savedAgents: SavedAgent[];
  // Composed sets of bundles saved from a place ("Cafe"), applied to other places from the Bundles panel.
  placeTemplates?: unknown[];
}

// A saved place template: a name and its bundles with their params.
export interface PlaceTemplate extends BundleTemplate { id: string }

/** The saved place templates that still read as templates. */
export const placeTemplates = (data: Pick<LibraryWorkspace, "placeTemplates">): PlaceTemplate[] => (data.placeTemplates ?? []).flatMap((entry) => {
  const read = bundleTemplateSchema.safeParse(entry);
  const id = entry && typeof entry === "object" && "id" in entry && typeof entry.id === "string" ? entry.id : "";
  return read.success && id ? [{ ...read.data, id }] : [];
});

// A Library category: its id, its name and its icon.
export type LibraryCategory = [id: string, name: string, icon: IconName];
export const categories: LibraryCategory[] = [
  ["societies", "Societies", "globe"], ["organizations", "Organizations", "org"], ["teams", "Teams", "people"],
  ["families", "Families", "home"], ["agents", "Agents", "agent"], ["skins", "Worlds", "map"], ["bodies", "Bodies", "footsteps"],
  ["simulation", "Simulation packages", "globe"], ["bundles", "Bundles", "nodes"],
  ["personality", "Voices", "person"], ["memory", "Starting memories", "memory"],
];
export const categoryHelp: Record<string, string> = {
  societies: "Complete worlds with organizations, households, laws and shared places.",
  organizations: "Multi-team groups such as newsrooms, studios and councils you can drop into any society.",
  teams: "Focused working squads and inner councils that plug into an organization or project.",
  families: "Households whose members share a home, routines and neighborhood ties.",
  agents: "Individual citizens with roles, skills and memory you can add to any team.",
  skins: "Project any society into a different city layout, transport system and architectural style.",
  bodies: "What people and agents look like in a world: robots, people, pets and city animals, each with its own walk. Looks only: give a world a mix, or one agent a look in its Profile.",
  simulation: "World systems such as transit networks and schedules you can enable in a society.",
  bundles: "What a place gives the agents in it: its space, rules, spots, things to use and networks. Add them to a place in its Tools tab, or save a place's set as a template.",
  personality: "How an agent speaks: its own lines, its talk with others and the narration about it. Pick one in the agent's Mind tab (saved to SOUL.md).",
  memory: "What an agent already knows on its first wake. Each point lands in its memory when a run starts (saved to MEMORY.md).",
};

const examples: readonly OrganizationExample[] = organizationExamples;
const exampleDesign = (slug: string) => examples.find((example) => example.slug === slug)?.design;

// The people a team entry names, as authored: its own project, or its group of an organization.
function teamPeople(entry: TeamEntry): readonly Person[] {
  if (!entry.subteam) return registryProjects[registryRef(entry)]?.people ?? [];
  const design = exampleDesign(parseEntryRef(entry.subteam.of).slug), id = entry.subteam.id;
  const groups = design && descendants(design, id);
  return design?.people.filter((person) => person.teamIds.some((team) => groups?.has(team))) ?? [];
}

// The built-in agent presets: the local newsroom and everyone in an official team, each once. Characters authored
// with a body of their own come first.
let builtAgents: LibraryItem[] | undefined;
const officialAgents = (): LibraryItem[] => builtAgents ??= [...new Map([
  ...exampleDesign("local-newsroom")?.people ?? [],
  ...registryEntries.filter((entry): entry is TeamEntry => entry.kind === "team").flatMap(teamPeople),
].map((agent) => [agent.id, agent])).values()]
  .sort((a, b) => Number(!a.bodyLook) - Number(!b.bodyLook))
  .map((agent) => ({ id: "official:" + agent.id, kind: "agent", name: agent.name, description: agent.role, definition: agentDefinition(agent) }));

// The starter bundles a browser run carries out, and the saved place templates, listed as Library items.
export const bundleItems = (data: Pick<LibraryWorkspace, "placeTemplates"> = {}): LibraryItem[] => [
  ...offeredBundles("place").map((bundle) => ({ id: "bundle:" + bundle.id, kind: "bundle", bundle: bundle.id, name: bundle.name, description: bundle.description })),
  ...placeTemplates(data).map((template) => ({
    id: "template:" + template.id, kind: "bundle", bundle: "template:" + template.id, name: template.name,
    description: "A place template: " + template.bundles.map((entry) => bundleById(entry.bundle)?.name ?? entry.bundle).join(", ") + ".",
  })),
];

export const entryRef = (library: SavedLibrary, entry: { id: string }): string => library.key + ":" + entry.id;

/** The voices or starting memories an agent can pick: the built-in ones, My library's and imported libraries' loaded entries. */
export function profilePresets(data: AssetSource & { libraries?: readonly SavedLibrary[] }, kind: "personality" | "memory"): CatalogItem[] {
  const shared = (data.libraries || []).flatMap((library) => library.entries.flatMap((entry): CatalogItem[] => {
    const definition = entry.definition ?? entry.cached;
    return entry.kind === kind && definition && "asset" in definition && definition.asset.text
      ? [{ ...definition.asset, id: entryRef(library, entry), name: entry.name }] : [];
  }));
  return [...catalog(data).filter((asset) => asset.kind === kind && asset.text), ...shared];
}

export function sharedItems(library: SavedLibrary): LibraryItem[] {
  return library.entries.map((entry) => ({ ...entry, id: entryRef(library, entry), shared: true, sourceName: library.name }));
}

function personalAgents(data: Pick<LibraryWorkspace, "savedAgents">): LibraryItem[] {
  return (data.savedAgents || []).map((agent) => (agent.kind === "agent" ? agent : { ...agent, kind: "agent" }));
}

// Every agent and asset an action can name by id: official agents, My library and imported libraries.
export function portableItems(data: LibraryWorkspace): LibraryItem[] {
  return [...officialAgents(), ...personalAgents(data), ...(data.libraries || []).flatMap(sharedItems)];
}

const templateKind = (item: Template): string =>
  item.teams.find((t) => t.id === item.root)?.groupType === "Household" ? "family" : libraryKind(item);
const categoryOf = (kind: string): string | undefined => (isEntryKind(kind) ? kindCategory[kind] : undefined);

// The user's own presets; items an older version saved as tools are no longer listed.
const personalAssets = (data: AssetSource): CatalogItem[] => (data.catalog || []).filter(isProfileAsset);

// The entries of one source ("official", "personal" or an imported library's id), by category.
export function libraryGroups(data: LibraryWorkspace, source: string): Record<string, LibraryItem[]> {
  const groups: Record<string, LibraryItem[]> = Object.fromEntries(categories.map(([key]) => [key, []]));
  const put = (kind: string, item: LibraryItem): void => {
    const group = groups[categoryOf(kind) ?? ""];
    if (!group) throw TypeError("No Library category for " + kind + ".");
    group.push(item);
  };
  if (source === "official") {
    for (const template of [...societyPresets(), ...presets()]) put(templateKind(template), template);
    for (const agent of officialAgents()) put("agent", agent);
    for (const asset of catalog({})) put(asset.kind, asset);
    groups.skins = [...skins.all];
    groups.bodies = bodyLooks.map((look): LibraryItem => ({ id: look.id, kind: "body", name: look.name, description: look.description }));
    groups.simulation = worldPackages;
    groups.bundles = bundleItems();
  } else if (source === "personal") {
    for (const template of data.favourites) put(templateKind(template), template);
    for (const agent of personalAgents(data)) put("agent", agent);
    for (const asset of personalAssets(data)) put(asset.kind, asset);
    groups.bundles = bundleItems(data).filter((item) => item.bundle?.startsWith("template:"));
  } else {
    const library = data.libraries.find((item) => item.id === source);
    if (library) for (const item of sharedItems(library)) put(item.kind ?? "", item);
  }
  return groups;
}

// My library as a noopolis.library.v1 index under the given name.
export function personalLibrary(data: LibraryWorkspace, name: string): LibraryIndex {
  if (!name.trim()) throw Error("Enter a name for your library.");
  const slug = (text: string): string => text.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70);
  const entries: { id: string; kind: string; name: string; description: string | undefined; definition: LibraryDefinition }[] = [];
  function add(kind: string, id: string, label: string, description: string | undefined, definition: LibraryDefinition): void {
    const base = kind + "-" + (slug(id) || "entry");
    let key = base;
    for (let i = 2; entries.some((item) => item.id === key); i++) key = base + "-" + i;
    entries.push({ id: key, kind, name: label, description, definition });
  }
  for (const t of data.favourites) {
    const design = projectFromTemplate(t);
    add(templateKind(t), t.id, t.name, design.description, { format: FORMAT, society: design });
  }
  for (const a of data.savedAgents)
    add("agent", a.id, a.name, a.description, { format: AGENT_FORMAT, agent: a.definition.agent });
  for (const a of personalAssets(data)) {
    if (isAssetKind(a.kind)) add(a.kind, a.id, a.name, a.description, { format: ASSET_FORMAT, asset: a });
  }
  return readLibrary({ format: LIBRARY_FORMAT, id: slug(name) || "my-library", name, entries });
}
