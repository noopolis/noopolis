import { gunzipSync } from "fflate";
import { DEFAULT_RUNTIME } from "./agent-execution.ts";
import type { Connection, Person } from "./schema.ts";

// The agent Spawnfile manifest that agentSource writes; wireTools adds the tool fields.
export interface AgentManifest {
  workspace: { docs: Record<string, unknown>; resources?: object[] };
  environment?: { mcp_servers: Connection[]; secrets?: { name: string | undefined; required: boolean }[] };
  [key: string]: unknown;
}
export const filterTar = "infrastructure/tool-access.tar";
const fileArg = "${workspace}/.noopolis-tools/tool-access.cjs";
/** The tool filter archive, from its packed text (#export-payload). */
export function filterArchive(compressedFilter: string): Uint8Array {
  return gunzipSync(Uint8Array.from(atob(compressedFilter), (ch) => ch.charCodeAt(0)));
}
export function wireTools(person: Person, manifest: AgentManifest): boolean {
  const target = typeof person.runtime === "object" ? person.runtime.name : person.runtime || DEFAULT_RUNTIME;
  if (target === "daimon")
    for (const server of person.tools) {
      if (!server.tools?.length)
        throw Error(
          person.name + " uses Daimon. List the available tools for " + server.name + " in Library, then reconnect it.",
        );
      if (
        server.transport === "stdio" &&
        !(server.command as string).startsWith("/") &&
        !(server.command as string).startsWith("${workspace}/")
      )
        throw Error(
          person.name + " uses Daimon. Give " + server.name + " an absolute command in Library, then reconnect it.",
        );
    }
  const narrowed = (s: Connection) => ["openclaw", "picoclaw"].includes(target) && s.tools?.length;
  const servers = person.tools.map((server): Connection => {
    if (!narrowed(server)) return server;
    return {
      name: server.name,
      transport: "stdio",
      command: "node",
      args: [fileArg, JSON.stringify(server)],
      tools: server.tools,
    };
  });
  if (servers.length) manifest.environment = { mcp_servers: servers };
  const filtered = person.tools.filter(narrowed);
  if (!filtered.length) return false;
  manifest.workspace.resources = [
    ...manifest.workspace.resources ?? [],
    {
      id: "noopolis-tool-access",
      kind: "bundle",
      source: "../../" + filterTar,
      mount: "./.noopolis-tools",
      mode: "readonly",
    },
  ];
  const secrets = [...new Set(filtered.map((s) => s.auth?.secret).filter(Boolean))];
  if (secrets.length) (manifest.environment as NonNullable<AgentManifest["environment"]>).secrets = secrets.map((name) => ({ name, required: true }));
  return true;
}
