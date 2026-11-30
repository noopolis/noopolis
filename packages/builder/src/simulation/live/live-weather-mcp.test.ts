import assert from "node:assert/strict";
import { test } from "vitest";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { parse, stringify } from "yaml";
import { registryWorld } from "../../presets/index.js";
import type { ProjectFiles, Society } from "@noopolis/model";
import { designFiles } from "../export/index.ts";

function text(files: Readonly<ProjectFiles>, name: string): string {
  const body = files[name];
  assert.equal(typeof body, "string", name);
  return String(body);
}

const execute = promisify(execFile);
test("the optional weather MCP reads the exported world's exact observation and the portable test catches a misplaced tool", async t => {
  const root = await mkdtemp(path.join(tmpdir(), "noopolis-forecast-"));
  t.onTestFinished(() => rm(root, { force: true, recursive: true }));
  const project: Society = registryWorld("organization/press-shift");
  assert.ok(project.liveSession);
  project.liveSession.ticks = 11;
  const files = designFiles(project);
  for (const [name, data] of Object.entries(files)) {
    const dest = path.join(root, name);
    await mkdir(path.dirname(dest), { recursive: true });
    await writeFile(dest, data);
  }
  const client = new Client({ name: "weather-test", version: "1" });
  const wire = (JSON.parse(text(files, "preview/weather-mcp.json")) as { mcpServers: { weather: { args: string[] } } }).mcpServers.weather;
  await client.connect(new StdioClientTransport({ command: process.execPath, args: wire.args, cwd: root }));
  t.onTestFinished(() => client.close());
  assert.deepEqual((await client.listTools()).tools.map(t => t.name), ["weather_current"]);
  const call = () => client.callTool({ name: "weather_current", arguments: {} });
  assert.equal((await call()).isError, true);
  await execute(process.execPath, ["preview/play.mjs", "--record", "--verify"], { cwd: root });
  const row = JSON.parse(String((await readFile(path.join(root, "session.jsonl"), "utf8")).trim().split("\n").at(-1))) as
    { sample: { tick: number; sim_time: number; variables: Record<string, number> } };
  const { tick, sim_time, variables } = row.sample;
  const fields = ["sun", "cloud", "rain", "wet", "wind", "direction"];
  assert.deepEqual((await call()).structuredContent, { tick, sim_time, ...Object.fromEntries(fields.map(k => [k, variables["weather_" + k]])) });
  const world = parse(text(files, "Simfile")) as { rules: Record<string, { when?: unknown }> };
  const rule = world.rules.print_edition;
  assert.ok(rule);
  rule.when = { event: "presence.arrived", actor: "kit", target: "desk" };
  await writeFile(path.join(root, "Simfile"), stringify(world));
  await assert.rejects(execute(process.execPath, ["preview/play.mjs", "--verify"], { cwd: root }), /kit was away from press at tick 0/);
});
