import { readFile } from "node:fs/promises";
import path from "node:path";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema, McpError, ErrorCode } from "@modelcontextprotocol/sdk/types.js";

const current = path.resolve(process.argv[2] || "weather-state.json");
const server = new Server({ name: "noopolis-weather", version: "1.0.0" }, { capabilities: { tools: {} } });
server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: [{
  name: "weather_current", description: "Read the latest completed Simfile tick. Cloud, rain, wet ground, sun and wind strength range from zero to one. Wind direction is in degrees.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
}] }));
server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
  if (params.name !== "weather_current" || Object.keys(params.arguments || {}).length)
    throw new McpError(ErrorCode.InvalidParams, "Call weather_current with no arguments.");
  try {
    const { tick, sim_time, cloud, rain, wet, sun, wind, direction } = JSON.parse(await readFile(current, "utf8"));
    if (!Number.isSafeInteger(tick) || tick < 0 || !Number.isFinite(sim_time) ||
        ![cloud, rain, wet, sun, wind].every(n => Number.isFinite(n) && n >= 0 && n <= 1) ||
        !Number.isFinite(direction) || direction < 0 || direction > 360) throw Error();
    const reading = { tick, sim_time, cloud, rain, wet, sun, wind, direction };
    return { structuredContent: reading, content: [{ type: "text", text: JSON.stringify(reading) }] };
  } catch {
    return { isError: true, content: [{ type: "text", text: "No completed weather reading. Run the project with --record or --pace." }] };
  }
});
server.connect(new StdioServerTransport()).catch(error => { process.stderr.write(String(error) + "\n"); process.exitCode = 1; });
