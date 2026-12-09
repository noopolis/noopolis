import { test } from "vitest";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { parse } from "yaml";
import { compileProject } from "../export/project-export.ts";
import { demo } from "./model.ts";
import { setAgentMind } from "./agent-body.ts";
import { filterTar } from "./tool-wiring.ts";
test("the exported local MCP lists and invokes only the tools enabled for the agent", async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), "noopolis-access-"));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  // An isolated two-tool MCP. Its log records every invocation that actually reached it.
  const log = path.join(dir, "calls"),
    upstream = path.join(dir, "fixture.cjs");
  await writeFile(
    upstream,
    `const fs=require("node:fs");require("node:readline").createInterface({input:process.stdin}).on("line",line=>{
 const m=JSON.parse(line);if(m.id===undefined)return;let result={};
 if(m.method==="initialize")result={protocolVersion:m.params.protocolVersion,capabilities:{tools:{}},serverInfo:{name:"fixture",version:"1"}};
 if(m.method==="tools/list")result={tools:["read","write"].map(name=>({name,inputSchema:{type:"object"}}))};
 if(m.method==="tools/call"){fs.appendFileSync(process.argv[2],m.params.name+"\\n");result={content:[{type:"text",text:"handled"}]};}
 process.stdout.write(JSON.stringify({jsonrpc:"2.0",id:m.id,result})+"\\n");});`,
  );
  const s = demo();
  const p = s.people[0];
  assert.ok(p);
  setAgentMind(p, { body: "llm" });
  p.runtime = "openclaw";
  p.toolsets = [
    {
      id: "kit",
      name: "Desk",
      connections: [
        {
          name: "desk",
          transport: "stdio",
          command: process.execPath,
          args: [upstream, log],
          tools: ["read", "write"],
        },
      ],
    },
  ];
  p.disabledTools = { desk: ["write"] };
  // The demo draws as a hierarchy, so no street session is involved.
  const files = compileProject(s, () => ({}));
  const archive = files[filterTar];
  assert.ok(archive instanceof Uint8Array);
  await writeFile(path.join(dir, "access.tar"), archive);
  execFileSync("tar", ["-xf", "access.tar"], { cwd: dir });
  const spec = parse(String(files["agents/maya/Spawnfile"])).environment.mcp_servers[0];
  const client = new Client({ name: "test", version: "1" });
  await client.connect(
    new StdioClientTransport({ command: process.execPath, args: [path.join(dir, "tool-access.cjs"), spec.args[1]] }),
  );
  t.onTestFinished(() => client.close());
  assert.deepEqual(
    (await client.listTools()).tools.map((t) => t.name),
    ["read"],
  );
  assert.deepEqual((await client.callTool({ name: "read", arguments: {} })).content, [{ type: "text", text: "handled" }]);
  await assert.rejects(client.callTool({ name: "write", arguments: {} }), /disabled/);
  assert.equal(await readFile(log, "utf8"), "read\n");
});
