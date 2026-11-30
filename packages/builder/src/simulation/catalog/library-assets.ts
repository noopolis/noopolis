// The Library's tool and preset assets: the built-in ones, legacy bundles, toolsets saved in projects and
// the user's own, and the MCP connections each one resolves to.
import { connection, isProfileAsset, mergeConnections, type Connection, type ConnectionInput, type LibraryAsset, type Society } from "@noopolis/model";

// An asset listed in the Library, always with an id.
export interface CatalogItem extends LibraryAsset { id: string }

// The workspace fields the asset catalog reads.
export interface AssetSource {
  toolBundles?: readonly unknown[] | undefined;
  societies?: readonly Society[] | undefined;
  catalog?: CatalogItem[] | undefined;
}

const stock: CatalogItem[] = [
  {
    id: "society-web",
    kind: "server",
    name: "Society web",
    description: "Search and read Markdown pages on a society’s web service.",
    server: {
      name: "society-web",
      transport: "streamable_http",
      url: "http://society-web:8080/mcp",
      tools: ["search", "read", "publish"],
    },
  },
  {
    id: "archive",
    kind: "server",
    name: "Shared archive",
    description: "Browse and add records in a group’s archive.",
    server: {
      name: "archive",
      transport: "streamable_http",
      url: "http://archive:8080/mcp",
      tools: ["find_record", "read_record", "add_record"],
    },
  },
  {
    id: "family-board",
    kind: "server",
    name: "Household board",
    description: "Read and update a shared board for one household.",
    server: {
      name: "household-board",
      transport: "streamable_http",
      url: "http://household-board:8080/mcp",
      tools: ["list_items", "add_item", "complete_item"],
    },
  },
  {
    id: "reader-kit",
    kind: "toolset",
    name: "Reader tools",
    description: "Search and read published pages.",
    members: [{ id: "society-web", tools: ["search", "read"] }],
  },
  {
    id: "archive-kit",
    kind: "toolset",
    name: "Archive lookup",
    description: "Find and read records.",
    members: [{ id: "archive", tools: ["find_record", "read_record"] }],
  },
  {
    id: "research-bundle",
    kind: "bundle",
    name: "Research desk",
    description: "A reader and archive toolset for a reporting team.",
    members: [{ id: "reader-kit" }, { id: "archive-kit" }],
  },
  {
    id: "careful-observer",
    kind: "personality",
    name: "Careful observer",
    description: "Patient, curious and attentive to detail.",
    text: "Ask for firsthand accounts. Distinguish what you observed from what you inferred. Speak plainly and leave room for uncertainty.",
  },
  {
    id: "field-notebook",
    kind: "memory",
    name: "Field notebook",
    description: "A starting memory document for a neighbourhood reporter.",
    text: "# Field notebook\n\nI learned the district by riding the evening bus. The archive keeps old route maps. I check dates before comparing them with the current timetable.\n",
  },
];

// A tool bundle saved by an older version: a name and its server list.
interface LegacyBundle { name?: unknown; tools?: unknown }
const isLoose = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const legacyBundle = (value: unknown): LegacyBundle => (isLoose(value) ? value : {});
const connectionList = (value: unknown): ConnectionInput[] | undefined =>
  Array.isArray(value) ? value.map((input: unknown) => (isLoose(input) ? input : {})) : undefined;

export function catalog(data: AssetSource): CatalogItem[] {
  const entries = new Map(stock.map((a) => [a.id, a]));
  for (const [i, value] of (data.toolBundles || []).entries()) {
    const id = "legacy-bundle-" + i, b = legacyBundle(value), connections = connectionList(b.tools);
    entries.set(id, { id, kind: "bundle", name: String(b.name), ...(connections ? { connections } : {}) });
  }
  for (const s of data.societies || [])
    for (const n of [s, ...s.teams, ...s.people])
      for (const a of n.toolsets || [])
        if (!entries.has(a.id) && a.id !== "native-tools") {
          const [server] = a.connections;
          entries.set(a.id, { ...a, kind: a.kind || "bundle", ...(a.kind === "server" && server ? { server } : {}) });
        }
  for (const a of data.catalog || []) entries.set(a.id, a);
  return [...entries.values()];
}

// The MCP connections an asset installs, following toolsets and bundles to their servers.
export function assetConnections(data: AssetSource, asset: LibraryAsset | undefined, chain: string[] = []): Connection[] {
  if (!asset || (asset.id !== undefined && chain.includes(asset.id)))
    throw Error("Choose an existing library item without circular references.");
  if (asset.connections) return mergeConnections(asset.connections);
  if (asset.kind === "server") return [connection(asset.server)];
  const items = catalog(data);
  return mergeConnections(
    (asset.members || []).flatMap((m) => {
      const source = items.find((a) => a.id === m.id);
      return assetConnections(data, source, asset.id === undefined ? chain : [...chain, asset.id]).map((c) => {
        if (!m.tools) return c;
        const tools = c.tools;
        if (tools && m.tools.some((t) => !tools.includes(t))) throw Error("Update the tools selected in " + asset.name + ".");
        return { ...c, tools: m.tools };
      });
    }),
  );
}

// Saves an asset to the user's catalog after checking every asset still resolves.
export function saveAsset(data: AssetSource, asset: CatalogItem): void {
  const changed = [...(data.catalog || []).filter((a) => a.id !== asset.id), asset];
  const next = { ...data, catalog: changed };
  for (const a of catalog(next)) if (!isProfileAsset(a)) assetConnections(next, a);
  data.catalog = changed;
}
