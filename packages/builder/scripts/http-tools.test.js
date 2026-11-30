import { test } from "vitest";
import assert from "node:assert/strict";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

test("a restricted HTTP server can be read and refuses direct calls to its other tools", async (t) => {
  const invoked = [];
  const server = http.createServer(async (req, res) => {
    if (req.method !== "POST") {
      res.writeHead(405).end();
      return;
    }
    let body = "";
    for await (const chunk of req) body += chunk;
    const msg = JSON.parse(body);
    if (msg.id === undefined) {
      res.writeHead(202).end();
      return;
    }
    let result = {};
    if (msg.method === "initialize")
      result = {
        protocolVersion: msg.params.protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: "fixture", version: "1" },
      };
    if (msg.method === "tools/list")
      result = { tools: ["read", "publish"].map((name) => ({ name, inputSchema: { type: "object" } })) };
    if (msg.method === "tools/call") {
      invoked.push(msg.params.name);
      result = { content: [{ type: "text", text: "Today's edition" }] };
    }
    res
      .writeHead(200, { "content-type": "application/json" })
      .end(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result }));
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  t.onTestFinished(() => new Promise((ok) => server.close(ok)));
  const spec = {
    name: "paper",
    transport: "streamable_http",
    url: "http://127.0.0.1:" + server.address().port + "/mcp",
    tools: ["read"],
  };
  const c = new Client({ name: "reader", version: "1" });
  try {
    await c.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [fileURLToPath(new URL("../scripts/tool-access.js", import.meta.url)), JSON.stringify(spec)],
      }),
    );
    assert.deepEqual(
      (await c.listTools()).tools.map((t) => t.name),
      ["read"],
    );
    assert.equal((await c.callTool({ name: "read", arguments: {} })).content[0].text, "Today's edition");
    await assert.rejects(c.callTool({ name: "publish", arguments: {} }), /disabled/);
    assert.deepEqual(invoked, ["read"]);
  } finally {
    await c.close();
  }
});
