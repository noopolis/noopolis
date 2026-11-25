import { gunzipSync } from "fflate";
import { compressedFilter } from "./filter-payload.js";
export const filterTar = "infrastructure/tool-access.tar";
const fileArg = "${workspace}/.noopolis-tools/tool-access.cjs";
export function filterArchive() {
  return gunzipSync(Uint8Array.from(atob(compressedFilter), (ch) => ch.charCodeAt(0)));
}
export function wireTools(person, manifest) {
  const target = typeof person.runtime === "object" ? person.runtime.name : person.runtime || "openclaw";
  if (target === "daimon")
    for (const server of person.tools) {
      if (!server.tools?.length)
        throw Error(
          person.name + " uses Daimon. List the available tools for " + server.name + " in Marketplace, then reconnect it.",
        );
      if (
        server.transport === "stdio" &&
        !server.command.startsWith("/") &&
        !server.command.startsWith("${workspace}/")
      )
        throw Error(
          person.name + " uses Daimon. Give " + server.name + " an absolute command in Marketplace, then reconnect it.",
        );
    }
  const narrowed = (s) => ["openclaw", "picoclaw"].includes(target) && s.tools?.length;
  const servers = person.tools.map((server) => {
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
    {
      id: "noopolis-tool-access",
      kind: "bundle",
      source: "../../" + filterTar,
      mount: "./.noopolis-tools",
      mode: "readonly",
    },
  ];
  const secrets = [...new Set(filtered.map((s) => s.auth?.secret).filter(Boolean))];
  if (secrets.length) manifest.environment.secrets = secrets.map((name) => ({ name, required: true }));
  return true;
}
