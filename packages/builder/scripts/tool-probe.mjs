// @ts-check
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

// The upstream runs on stdio and records only requests that actually reached it.
if (process.argv[2] === "--provide") {
  const [log = "", tools = "[]"] = process.argv.slice(3);
  /** @type {string[]} */
  const names = JSON.parse(tools);
  for await (const line of createInterface({ input: process.stdin })) {
    const request = JSON.parse(line);
    if (request.id === undefined) continue;
    let result;
    if (request.method === "initialize") {
      result = {
        protocolVersion: request.params.protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: "local-probe", version: "1" },
      };
    } else if (request.method === "tools/list") {
      result = { tools: names.map((name) => ({ name, inputSchema: { type: "object" } })) };
    } else if (request.method === "tools/call") {
      appendFileSync(log, JSON.stringify(request.params.name) + "\n");
      result = { content: [{ type: "text", text: "handled " + request.params.name }] };
    }
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: request.id, result }) + "\n");
  }
}

/** @param {string} archive @param {string[]} granted @param {string[]} disabled */
export async function probeToolFilter(archive, granted, disabled) {
  const scratch = mkdtempSync(path.join(tmpdir(), "noopolis-probe-"));
  /** @type {import("node:child_process").ChildProcess | undefined} */
  let child;
  /** @type {NodeJS.Timeout | undefined} */
  let timer;
  try {
    const file = path.join(scratch, "tool-access.cjs");
    const program = execFileSync("tar", ["-xOf", archive, "tool-access.cjs"], { maxBuffer: 8 * 1024 * 1024 });
    writeFileSync(file, program);
    const log = path.join(scratch, "calls.jsonl");
    writeFileSync(log, "");
    const names = [...new Set(disabled.filter((name) => name !== "*" && !granted.includes(name)))];
    let extra = "noopolis_probe_ungranted";
    while (granted.includes(extra)) extra += "_";
    names.push(extra);
    const fixture = {
      name: "local-probe", transport: "stdio", command: process.execPath, tools: granted,
      args: [fileURLToPath(import.meta.url), "--provide", log, JSON.stringify([...granted, ...new Set(names)])],
    };
    const filter = spawn(process.execPath, [file, JSON.stringify(fixture)], {
      cwd: scratch, env: {}, stdio: ["pipe", "pipe", "inherit"],
    });
    child = filter;
    const exited = new Promise((resolve, reject) => {
      filter.once("error", reject);
      filter.once("close", (code, signal) => resolve({ code, signal }));
    });
    timer = setTimeout(() => filter.kill("SIGKILL"), 10_000);
    const replies = createInterface({ input: filter.stdout })[Symbol.asyncIterator]();
    let lastId = 0;
    /** @param {Record<string, unknown>} message */
    function send(message) {
      filter.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");
    }
    /** @param {string} method @param {unknown} params */
    async function request(method, params) {
      const id = ++lastId;
      send({ id, method, params });
      for (;;) {
        const line = await replies.next();
        assert.ok(!line.done, "The exported tool filter closed during " + method);
        const reply = JSON.parse(line.value);
        if (reply.id === id) return reply;
      }
    }
    try {
      const hello = await request("initialize", {
        protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "project-check", version: "1" },
      });
      assert.ok(hello.result?.capabilities?.tools, "Tool filter handshake");
      send({ method: "notifications/initialized" });
      const listed = await request("tools/list", {});
      assert.deepEqual(listed.result.tools.map((/** @type {{ name: string }} */ tool) => tool.name).sort(), [...granted].sort());
      for (const name of granted) {
        const reply = await request("tools/call", { name, arguments: {} });
        assert.equal(reply.result?.content?.[0]?.text, "handled " + name, name);
      }
      for (const name of names) {
        const reply = await request("tools/call", { name, arguments: {} });
        assert.match(reply.error?.message || "", /disabled/i, name);
      }
      const calls = readFileSync(log, "utf8").trim().split("\n").filter(Boolean).map((row) => JSON.parse(row));
      assert.deepEqual(calls, granted, "Calls received by the local tool server");
    } finally {
      filter.stdin.end();
      await exited;
    }
  } finally {
    clearTimeout(timer);
    child?.kill();
    rmSync(scratch, { recursive: true, force: true });
  }
}
