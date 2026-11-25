import { organizationExamples } from "#marketplace-organizations";
import { catalog, assetConnections, assetKinds, isProfileAsset } from "./catalog.js";
import { presets } from "./presets.js";
import { projectFromTemplate, societyPresets, templateType } from "./projects.js";
import { worldPackages } from "./simulation.js";
import { skinCatalog } from "./scene-kind.js";
import { FORMAT } from "./model.js";
import { AGENT_FORMAT, ASSET_FORMAT, LIBRARY_FORMAT, agentDefinition, kindCategory, readLibrary } from "./library-format.js";
import { entryRef } from "./library-store.js";

export const categories = [
  ["societies", "Societies", "globe"], ["organizations", "Organizations", "org"], ["teams", "Teams", "people"],
  ["families", "Families", "home"], ["agents", "Agents", "agent"], ["skins", "Visual skins", "layers"],
  ["simulation", "Simulation packages", "globe"], ["server", "MCP servers", "code"], ["toolset", "Toolsets", "layers"],
  ["bundle", "Tool bundles", "library"], ["personality", "Voice presets", "person"], ["memory", "Starting memories", "memory"],
];
export const categoryHelp = {
  server: "An MCP server provides tools. Connect it to a society, group or individual agent.",
  toolset: "A toolset selects tools from MCP servers. Agents inherit toolsets installed on their society or group.",
  bundle: "A bundle installs several toolsets together on a society, group or individual agent.",
  personality: "A voice preset gives an agent speaking and behavior instructions. Applying it fills in SOUL.md.",
  memory: "A starting memory fills in MEMORY.md with information an agent begins with.",
};
const newsroom = organizationExamples.find((example) => example.slug === "local-newsroom");
const officialAgents = (newsroom?.design.people || []).map((agent) => ({
  id: "official:" + agent.id, kind: "agent", name: agent.name, description: agent.role, definition: agentDefinition(agent),
}));
export function sharedItems(library) {
  return library.entries.map((entry) => ({ ...entry, id: entryRef(library, entry), shared: true, sourceName: library.name }));
}

function personalAgents(data) {
  return (data.savedAgents || []).map(agent => agent.kind === "agent" ? agent : { ...agent, kind: "agent" });
}

export function portableItems(data) {
  return [...officialAgents, ...personalAgents(data), ...(data.libraries || []).flatMap(sharedItems)];
}
const templateKind = (item) => item.teams.find((t) => t.id === item.root)?.groupType === "Household" ? "family" : templateType(item);

export function libraryGroups(data, source) {
  const groups = Object.fromEntries(categories.map(([key]) => [key, []]));
  const put = (kind, item) => groups[kindCategory[kind]].push(item);
  if (source === "official") {
    for (const template of [...societyPresets, ...presets]) put(templateKind(template), template);
    for (const agent of officialAgents) put("agent", agent);
    for (const asset of catalog({})) put(asset.kind, asset);
    groups.skins = skinCatalog;
    groups.simulation = worldPackages;
  } else if (source === "personal") {
    for (const template of data.favourites) put(templateKind(template), template);
    for (const agent of personalAgents(data)) put("agent", agent);
    for (const asset of personalAssets(data)) put(asset.kind, asset);
  } else {
    const library = data.libraries.find((item) => item.id === source);
    if (library) for (const item of sharedItems(library)) put(item.kind, item);
  }
  return groups;
}

function personalAssets(data) {
  const legacy = catalog(data).filter((item) => item.id.startsWith("legacy-bundle-"));
  return [...new Map([...legacy, ...(data.catalog || [])].map((a) => [a.id, a])).values()];
}

export function personalLibrary(data, name) {
  if (!name.trim()) throw Error("Enter a name for your library.");
  const slug = (text) => text.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70);
  const entries = [];
  function add(kind, id, label, description, definition) {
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
    if (!Object.hasOwn(assetKinds, a.kind)) continue;
    const asset = isProfileAsset(a) ? a : { ...a, connections: assetConnections(data, a) };
    add(a.kind, a.id, a.name, a.description, { format: ASSET_FORMAT, asset });
  }
  return readLibrary({ format: LIBRARY_FORMAT, id: slug(name) || "my-library", name, entries });
}
