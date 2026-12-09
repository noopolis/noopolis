// The Library file format: a noopolis.library.v1 index whose entries carry, or link to, an agent, a tool or
// preset asset, or a whole design. Reading checks untrusted JSON and returns typed definitions.
import { mergeConnections, type ConnectionInput } from "./access.ts";
import { portraitOf, traitsOf } from "./model.ts";
import { COLORS, FORMAT } from "./model-schema.ts";
import type { Person, Society } from "./schema.ts";
import { validateSociety } from "./validation.ts";

export const LIBRARY_FORMAT = "noopolis.library.v1";
export const AGENT_FORMAT = "noopolis.agent.v1";
export const ASSET_FORMAT = "noopolis.asset.v1";

// The kinds of Library assets and their labels.
export const assetKinds = {
  server: "MCP server",
  toolset: "Toolset",
  bundle: "Tool bundle",
  personality: "Voice",
  memory: "Starting memory",
} as const;
export type AssetKind = keyof typeof assetKinds;
export const isAssetKind = (kind: unknown): kind is AssetKind => typeof kind === "string" && Object.hasOwn(assetKinds, kind);
// A voice or memory preset: Markdown text rather than tools.
export const isProfileAsset = (a: { kind?: string | undefined } | null | undefined): boolean =>
  a?.kind === "personality" || a?.kind === "memory";

/** A starting memory document (MEMORY.md) as separate memories: each bullet or paragraph, without headings or list marks. */
export function memoryEntries(markdown: string): string[] {
  const entries: string[] = [];
  let open = false;
  for (const raw of markdown.split(/\r?\n/u)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) { open = false; continue; }
    const item = /^(?:[-*+]|\d+[.)])\s+(.*)$/u.exec(line);
    if (item?.[1]) { entries.push(item[1].trim()); open = true; continue; }
    if (open && entries.length) entries[entries.length - 1] += " " + line;
    else { entries.push(line); open = true; }
  }
  return entries.filter(Boolean);
}

export type GroupKind = "society" | "organization" | "team" | "family";
export type EntryKind = GroupKind | "agent" | AssetKind;
// The Library category each entry kind is listed under.
export const kindCategory: Record<EntryKind, string> = {
  society: "societies", organization: "organizations", team: "teams", family: "families", agent: "agents",
  server: "server", toolset: "toolset", bundle: "bundle", personality: "personality", memory: "memory",
};
export const isEntryKind = (kind: unknown): kind is EntryKind => typeof kind === "string" && Object.hasOwn(kindCategory, kind);

// A component of a toolset or bundle: another asset, optionally narrowed to some of its tools.
export interface AssetMember { id: string; tools?: string[] }

// A Library asset: an MCP server, a toolset or bundle of them, or a voice or memory preset.
// Its kind is an AssetKind, or whatever kind a toolset saved in a project names.
export interface LibraryAsset {
  id?: string | undefined;
  kind: string;
  name: string;
  description?: string | undefined;
  notes?: string | undefined;
  text?: string | undefined;
  server?: ConnectionInput | undefined;
  members?: AssetMember[] | undefined;
  connections?: ConnectionInput[] | undefined;
  // Set on entries of an imported library.
  shared?: boolean | undefined;
  icon?: string | undefined;
}

export interface AgentDefinition { format: typeof AGENT_FORMAT; agent: Person }
export interface AssetDefinition { format: typeof ASSET_FORMAT; asset: LibraryAsset }
export interface DesignDefinition { format: typeof FORMAT; society: Society }
export type LibraryDefinition = AgentDefinition | AssetDefinition | DesignDefinition;

export interface LibraryEntry {
  id: string;
  name: string;
  kind: EntryKind;
  description: string;
  url?: string;
  definition?: LibraryDefinition;
}
export interface LibraryIndex { format: typeof LIBRARY_FORMAT; id: string; name: string; entries: LibraryEntry[] }

type Loose = Record<string, unknown>;
const isLoose = (value: unknown): value is Loose => typeof value === "object" && value !== null;
const slug = (value: unknown): value is string => typeof value === "string" && /^[a-z0-9][a-z0-9-]{0,95}$/.test(value);
const named = (value: unknown): value is string => typeof value === "string" && !!value.trim();

export function libraryUrl(input: unknown, base?: string): string {
  try {
    if (!named(input)) throw Error();
    const url = new URL(input.trim(), base);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) throw Error();
    url.hash = "";
    return url.href;
  } catch {
    throw Error("Enter an HTTP or HTTPS link to a JSON file.");
  }
}

// An agent as the Library stores it: its portrait and traits fixed, without its place in a project.
export function agentDefinition(profile: Person): AgentDefinition {
  const agent = structuredClone(profile);
  agent.portrait = portraitOf(profile);
  agent.traits = traitsOf(profile);
  for (const key of ["teamIds", "toolContext", "mnemeId", "position", "overviewPosition"]) delete agent[key];
  return { format: AGENT_FORMAT, agent };
}

function readAsset(kind: AssetKind, asset: unknown): AssetDefinition {
  if (!isLoose(asset) || asset.kind !== kind || !named(asset.name)) throw Error("The asset definition needs a matching kind and name.");
  const result: LibraryAsset = { kind, name: asset.name, description: String(asset.description || ""), notes: String(asset.notes || "") };
  if (isProfileAsset(result)) {
    if (!named(asset.text)) throw Error("The profile needs a Markdown document.");
    result.text = asset.text;
  } else {
    const inputs = asset.connections || (kind === "server" && asset.server ? [asset.server] : null);
    if (!Array.isArray(inputs) || !inputs.length || (kind === "server" && inputs.length !== 1))
      throw Error("The definition needs its MCP connections.");
    result.connections = mergeConnections(inputs.map((input: unknown) => (isLoose(input) ? input : {})));
    const [server] = result.connections;
    if (kind === "server" && server) result.server = server;
  }
  return { format: ASSET_FORMAT, asset: result };
}

export function readDefinition(kind: string, document: unknown): LibraryDefinition {
  const doc = isLoose(document) ? document : {};
  if (kind === "agent" && doc.format === AGENT_FORMAT && doc.agent) {
    const agent: Loose = { role: "", story: "", goal: "", instructions: "", tools: [], ...(isLoose(doc.agent) ? doc.agent : {}) };
    delete agent.toolContext;
    // Checked as the one member of an organization: an agent with no world is no body, so it keeps its runtime.
    const id = agent.id === "profile" || agent.id === "profile-team" ? "profile-1" : "profile";
    const team = { id: id + "-team", name: "Profile", parentId: null, color: COLORS[0], description: "", mode: "swarm", dynamics: "" };
    agent.teamIds = [team.id];
    const [person] = validateSociety({ id, name: "Profile", description: "", projectType: "organization", rootGroupId: team.id,
      teams: [team], people: [agent], relations: [] }).people;
    if (person) return agentDefinition(person);
  }
  if (isAssetKind(kind) && doc.format === ASSET_FORMAT) return readAsset(kind, doc.asset);
  if (doc.format === FORMAT && doc.society) {
    const design = validateSociety(doc.society);
    const type = design.projectType || "society";
    const root = design.teams.find((team) => team.id === design.rootGroupId);
    if (kind === type || (kind === "family" && type === "team" && root?.groupType === "Household"))
      return { format: FORMAT, society: design };
  }
  throw Error("The definition does not match the listed kind (" + kind + ").");
}

export function readLibrary(doc: unknown, base?: string): LibraryIndex {
  if (!isLoose(doc) || doc.format !== LIBRARY_FORMAT || !slug(doc.id) || !named(doc.name) || !Array.isArray(doc.entries))
    throw Error("Expected a noopolis.library.v1 JSON file with an id, name and entries.");
  const ids = new Set<string>();
  const entries = doc.entries.map((entry: unknown): LibraryEntry => {
    if (!isLoose(entry) || !slug(entry.id) || !named(entry.name) || !isEntryKind(entry.kind))
      throw Error("Each library entry needs a unique id, a name and a supported kind.");
    if (ids.has(entry.id)) throw Error("Duplicate library entry: " + entry.id);
    ids.add(entry.id);
    if (Object.hasOwn(entry, "url") === Object.hasOwn(entry, "definition"))
      throw Error("Give " + entry.name + " either a definition or a JSON URL.");
    return {
      id: entry.id, name: entry.name.trim(), kind: entry.kind, description: String(entry.description || ""),
      ...(Object.hasOwn(entry, "url")
        ? { url: libraryUrl(entry.url, base) }
        : { definition: readDefinition(entry.kind, entry.definition) }),
    };
  });
  return { format: LIBRARY_FORMAT, id: doc.id, name: doc.name.trim(), entries };
}
