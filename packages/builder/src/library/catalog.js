import { connection, mergeConnections } from "../core/index.js";

const stock = [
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
export const assetKinds = {
  server: "MCP server",
  toolset: "Toolset",
  bundle: "Tool bundle",
  personality: "Voice preset",
  memory: "Starting memory",
};
export const isProfileAsset = (a) => a?.kind === "personality" || a?.kind === "memory";
export function catalog(data) {
  const entries = new Map(stock.map((a) => [a.id, a]));
  for (const [i, b] of (data.toolBundles || []).entries()) {
    const id = "legacy-bundle-" + i;
    entries.set(id, { id, kind: "bundle", name: b.name, connections: b.tools });
  }
  for (const s of data.societies || [])
    for (const n of [s, ...s.teams, ...s.people])
      for (const a of n.toolsets || [])
        if (!entries.has(a.id) && a.id !== "native-tools")
          entries.set(a.id, {
            ...a,
            kind: a.kind || "bundle",
            ...(a.kind === "server" ? { server: a.connections[0] } : {}),
          });
  for (const a of data.catalog || []) entries.set(a.id, a);
  return [...entries.values()];
}
export function assetConnections(data, asset, chain = []) {
  if (!asset || chain.includes(asset.id)) throw Error("Choose an existing library item without circular references.");
  if (asset.connections) return mergeConnections(asset.connections);
  if (asset.kind === "server") return [connection(asset.server)];
  const items = catalog(data);
  return mergeConnections(
    (asset.members || []).flatMap((m) => {
      const source = items.find((a) => a.id === m.id);
      return assetConnections(data, source, [...chain, asset.id]).map((c) => {
        if (!m.tools) return c;
        if (c.tools && m.tools.some((t) => !c.tools.includes(t)))
          throw Error("Update the tools selected in " + asset.name + ".");
        return { ...c, tools: m.tools };
      });
    }),
  );
}
export function saveAsset(data, asset) {
  const changed = [...(data.catalog || []).filter((a) => a.id !== asset.id), asset];
  const next = { ...data, catalog: changed };
  for (const a of catalog(next)) if (!isProfileAsset(a)) assetConnections(next, a);
  data.catalog = changed;
}
