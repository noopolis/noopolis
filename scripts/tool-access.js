// Exported only for targets whose MCP configuration accepts an entire server.
// The process exposes the selected tool names and forwards calls to the configured MCP.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { ListToolsRequestSchema, CallToolRequestSchema, ErrorCode, McpError } from "@modelcontextprotocol/sdk/types.js";

function transport(spec) {
  if (spec.transport === "stdio")
    return new StdioClientTransport({ command: spec.command, args: spec.args, env: spec.env });
  const url = new URL(spec.url);
  const headers = {};
  if (spec.auth) {
    const token = process.env[spec.auth.secret];
    if (!token) throw Error("Missing credential for " + spec.name);
    if (spec.auth.mode === "bearer") headers.Authorization = "Bearer " + token;
    else headers[spec.auth.secret] = token;
  }
  const requestInit = { headers, redirect: "error" };
  if (spec.transport === "sse")
    return new SSEClientTransport(url, {
      requestInit,
      eventSourceInit: {
        fetch: (url, init) => fetch(url, { ...init, redirect: "error", headers: { ...init.headers, ...headers } }),
      },
    });
  return new StreamableHTTPClientTransport(url, { requestInit });
}
async function main() {
  const spec = JSON.parse(process.argv[2]);
  const allow = new Set(spec.tools);
  if (!allow.size) throw Error("This connection needs at least one allowed tool.");
  const identity = { name: "noopolis-tool-access", version: "1.0.0" };
  const client = new Client(identity);
  const server = new Server(identity, { capabilities: { tools: {} } });
  server.setRequestHandler(ListToolsRequestSchema, async ({ params }, extra) => {
    const page = await client.listTools(params, { signal: extra.signal });
    return { ...page, tools: page.tools.filter((t) => allow.has(t.name)) };
  });
  server.setRequestHandler(CallToolRequestSchema, ({ params }, extra) => {
    if (!allow.has(params.name)) throw new McpError(ErrorCode.InvalidParams, "Tool is disabled for this agent.");
    return client.callTool(params, undefined, { signal: extra.signal });
  });
  server.onclose = () => client.close();
  await client.connect(transport(spec));
  await server.connect(new StdioServerTransport());
  process.stdin.once("end", () => server.close());
  process.once("SIGTERM", () => server.close());
  process.once("SIGINT", () => server.close());
}
main().catch((err) => {
  process.stderr.write(err.message + "\n");
  process.exitCode = 1;
});
