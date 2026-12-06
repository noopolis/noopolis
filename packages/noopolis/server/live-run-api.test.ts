import assert from "node:assert/strict";
import http, { type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test, type TestContext } from "vitest";
import { parse } from "yaml";
import {
  demo,
  readAgentModel,
  RUN_TARGETS_FORMAT,
  setAgentModel,
  setAgentRuntime,
} from "@noopolis/model";
import type { LiveRunProbes } from "./live-run-probes.ts";
import { hasValidToken } from "./live-run-api.ts";
import { startNoopolis, validHost } from "./server.ts";
import { loadWorkspace, saveWorkspace } from "./workspace.ts";

async function tempFolder(t: TestContext): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "noopolis-live-run-"));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

function stubProbes(overrides: Partial<LiveRunProbes> = {}): LiveRunProbes {
  return {
    async detectMachine() {
      return {
        platform: "darwin",
        osLabel: "macOS",
        arch: "arm64",
        cpuModel: "Apple M3",
        cpuCores: 12,
        memoryTotalBytes: 36 * 1024 ** 3,
        docker: { installed: true, running: true, version: "27.0.0" },
      };
    },
    async sampleStats() {
      return {
        cpuPercent: 18,
        memoryUsedBytes: 12 * 1024 ** 3,
        memoryTotalBytes: 36 * 1024 ** 3,
        containers: { available: true, running: 2, total: 4 },
        sampledAt: 1700000000000,
      };
    },
    async detectAuth() {
      return [
        { id: "claude-code", label: "Claude Code", installed: true, loggedIn: true, detail: "Signed in" },
        { id: "codex", label: "Codex", installed: true, loggedIn: false, detail: "Not signed in" },
        { id: "ollama", label: "Ollama", installed: false, loggedIn: false, running: false, models: [], detail: "Not installed" },
      ];
    },
    async detectClis() {
      return {
        spawnfile: { installed: false, installCommand: "npm install -g spawnfile" },
        simfile: { installed: false },
      };
    },
    async probeRun(_root, installed) {
      return installed
        ? { state: "stopped", running: false, detail: "Stopped" }
        : { state: "unavailable", running: false, detail: "Spawnfile CLI not installed" };
    },
    async probeMoltnet() {
      return { reachable: false, probed: false, detail: "Offline" };
    },
    async controlRun(_root, _action, installed) {
      return installed
        ? { ok: true, running: false, message: "Stopped" }
        : { ok: false, running: false, message: "Spawnfile CLI not found. Run: npm install -g spawnfile" };
    },
    ...overrides,
  };
}

function rawRequest(port: number, reqPath: string, headers: Record<string, string>): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, path: reqPath, method: "GET", headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf8") }));
    });
    req.on("error", reject);
    req.end();
  });
}

test("stats endpoint requires the launcher session token and enforces loopback-only host checks", async (t) => {
  const root = await tempFolder(t);
  const { server, url, token } = await startNoopolis({ folder: root, port: 0, liveRunProbes: stubProbes() });
  t.onTestFinished(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const addr = server.address() as AddressInfo;
  assert.equal(addr.address, "127.0.0.1", "launcher binds 127.0.0.1 only");

  // Direct check that non-loopback remote addresses are rejected even with a matching Host header.
  const spoofedReq = {
    socket: { remoteAddress: "192.168.1.99", localPort: addr.port },
    headers: { host: `127.0.0.1:${addr.port}` },
  } as unknown as IncomingMessage;
  assert.equal(validHost(spoofedReq), false);
  const loopbackReq = {
    socket: { remoteAddress: "127.0.0.1", localPort: addr.port },
    headers: { host: `127.0.0.1:${addr.port}` },
  } as unknown as IncomingMessage;
  assert.equal(validHost(loopbackReq), true);

  // Missing token -> 401.
  const noToken = await fetch(new URL("api/live-run/stats", url));
  assert.equal(noToken.status, 401);

  // Wrong token -> 401.
  const badToken = await fetch(new URL("api/live-run/stats", url), {
    headers: { "X-Noopolis-Token": "0".repeat(token.length) },
  });
  assert.equal(badToken.status, 401);
  assert.equal(hasValidToken({ headers: { "x-noopolis-token": "wrong" } } as unknown as IncomingMessage, token), false);

  // DNS-rebinding Host header -> 421 even with the valid token.
  const badHost = await rawRequest(addr.port, "/api/live-run/stats", {
    Host: `evil.example:${addr.port}`,
    "X-Noopolis-Token": token,
  });
  assert.equal(badHost.status, 421);

  // Valid loopback + valid token -> 200 with live stats and honest non-running state.
  const ok = await fetch(new URL("api/live-run/stats", url), {
    headers: { "X-Noopolis-Token": token },
  });
  assert.equal(ok.status, 200);
  const stats = (await ok.json()) as {
    cpuPercent: number;
    memoryUsedBytes: number;
    memoryTotalBytes: number;
    containers: { available: boolean; running: number; total: number };
    run: { state: string; running: boolean };
  };
  assert.equal(stats.cpuPercent, 18);
  assert.equal(stats.containers.running, 2);
  assert.equal(stats.run.running, false);
  assert.equal(stats.run.state, "unavailable");
});

test("targets persist to .noopolis/run-targets.json and start refuses without Spawnfile CLI or on remote targets", async (t) => {
  const root = await tempFolder(t);
  const { server, url, token } = await startNoopolis({ folder: root, port: 0, liveRunProbes: stubProbes() });
  t.onTestFinished(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const origin = url.replace(/\/$/, "");

  const statusRes = await fetch(new URL("api/live-run/status", url), {
    headers: { "X-Noopolis-Token": token },
  });
  assert.equal(statusRes.status, 200);
  const status = (await statusRes.json()) as {
    clis: { spawnfile: { installed: boolean; installCommand?: string } };
    targets: { selectedTargetId: string; targets: { id: string; host: string }[] };
  };
  assert.equal(status.clis.spawnfile.installed, false);
  assert.equal(status.clis.spawnfile.installCommand, "npm install -g spawnfile");
  assert.equal(status.targets.selectedTargetId, "local");

  // Cross-origin POST without Origin is rejected even with token.
  const noOrigin = await fetch(new URL("api/live-run/targets", url), {
    method: "POST",
    headers: { "X-Noopolis-Token": token, "Content-Type": "application/json" },
    body: JSON.stringify(status.targets),
  });
  assert.equal(noOrigin.status, 403);

  // Save a declared LAN target into the project folder.
  const updatedTargets = {
    format: RUN_TARGETS_FORMAT,
    selectedTargetId: "lan-4090",
    targets: [
      { id: "lan-4090", name: "Studio GPU", kind: "lan", host: "192.168.1.42", detail: "RTX 4090 · Ollama" },
      { id: "cloud-box", name: "Cloud box", kind: "cloud", host: "fsn1.example", detail: "SSH tunnel" },
    ],
  };
  const saveRes = await fetch(new URL("api/live-run/targets", url), {
    method: "POST",
    headers: {
      "X-Noopolis-Token": token,
      Origin: origin,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(updatedTargets),
  });
  assert.equal(saveRes.status, 200);
  const onDisk = JSON.parse(await readFile(path.join(root, ".noopolis/run-targets.json"), "utf8")) as typeof updatedTargets;
  assert.equal(onDisk.selectedTargetId, "lan-4090");
  assert.equal(onDisk.targets[0]?.host, "192.168.1.42");

  // Starting while a remote target is selected is refused plainly.
  const startRemote = await fetch(new URL("api/live-run/start", url), {
    method: "POST",
    headers: { "X-Noopolis-Token": token, Origin: origin, "Content-Type": "application/json" },
    body: "{}",
  });
  assert.equal(startRemote.status, 409);
  const startRemoteBody = (await startRemote.json()) as { running: boolean; error: string };
  assert.equal(startRemoteBody.running, false);
  assert.match(startRemoteBody.error, /later slice/i);

  // Switch back to local: starting still refuses because Spawnfile CLI is absent.
  await fetch(new URL("api/live-run/targets", url), {
    method: "POST",
    headers: { "X-Noopolis-Token": token, Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ ...updatedTargets, selectedTargetId: "local" }),
  });
  const startLocal = await fetch(new URL("api/live-run/start", url), {
    method: "POST",
    headers: { "X-Noopolis-Token": token, Origin: origin, "Content-Type": "application/json" },
    body: "{}",
  });
  assert.equal(startLocal.status, 409);
  const startLocalBody = (await startLocal.json()) as { running: boolean; message: string };
  assert.equal(startLocalBody.running, false);
  assert.match(startLocalBody.message, /npm install -g spawnfile/);
});

test("writing an agent model change back to the project emits Spawnfile execution.model.primary", async (t) => {
  const root = await tempFolder(t);
  const initial = (await loadWorkspace(root)).view;
  const society = demo();
  const agent = society.people[0];
  assert.ok(agent);

  setAgentRuntime(agent, "openclaw");
  setAgentModel(agent, {
    provider: "anthropic",
    name: "claude-sonnet-4-5",
    auth: { method: "claude-code" },
  });

  const saved = await saveWorkspace(root, { revision: initial.revision, society });
  const manifestRaw = await readFile(path.join(root, saved.target, "agents", agent.id, "Spawnfile"), "utf8");
  const manifest = parse(manifestRaw) as {
    runtime?: string;
    execution?: { model?: { primary?: { provider?: string; name?: string; auth?: { method?: string } } } };
  };
  assert.equal(manifest.runtime, "openclaw");
  assert.deepEqual(manifest.execution?.model?.primary, {
    provider: "anthropic",
    name: "claude-sonnet-4-5",
    auth: { method: "claude-code" },
  });

  // Update the model again and verify the new revision round-trips through loadWorkspace.
  setAgentModel(agent, {
    provider: "openai",
    name: "gpt-5.4",
    auth: { method: "codex" },
  });
  const second = await saveWorkspace(root, { revision: saved.revision, society });
  const reloaded = (await loadWorkspace(root)).view.society;
  const reloadedAgent = reloaded?.people.find((p) => p.id === agent.id);
  assert.ok(reloadedAgent);
  assert.deepEqual(readAgentModel(reloadedAgent), {
    provider: "openai",
    name: "gpt-5.4",
    auth: { method: "codex" },
  });
  const secondRaw = await readFile(path.join(root, second.target, "agents", agent.id, "Spawnfile"), "utf8");
  assert.match(secondRaw, /provider: openai/);
  assert.match(secondRaw, /name: gpt-5\.4/);
  assert.match(secondRaw, /method: codex/);
});

test("start and stop return asynchronously with 202, report progress via polling, and refuse concurrent operations", async (t) => {
  const root = await tempFolder(t);
  const pending: { resolve: ((value: { ok: boolean; running: boolean; message: string }) => void) | null } = { resolve: null };
  let running = false;
  let calls = 0;
  const probes = stubProbes({
    async detectClis() {
      return {
        spawnfile: { installed: true, version: "0.2.0", installCommand: "npm install -g spawnfile" },
        simfile: { installed: false },
      };
    },
    async probeRun() {
      return running
        ? { state: "running", running: true, detail: "Running" }
        : { state: "stopped", running: false, detail: "Stopped" };
    },
    controlRun(_root, action) {
      calls += 1;
      return new Promise((resolve) => {
        pending.resolve = (res) => {
          if (res.ok) running = action === "start";
          resolve(res);
        };
      });
    },
  });
  const { server, url, token } = await startNoopolis({ folder: root, port: 0, liveRunProbes: probes });
  t.onTestFinished(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const origin = url.replace(/\/$/, "");
  const post = (endpoint: string) =>
    fetch(new URL(endpoint, url), {
      method: "POST",
      headers: { "X-Noopolis-Token": token, Origin: origin, "Content-Type": "application/json" },
      body: "{}",
    });

  // Start returns 202 immediately while controlRun is still pending (never blocks for 60s).
  const startRes = await post("api/live-run/start");
  assert.equal(startRes.status, 202);
  const startBody = (await startRes.json()) as { ok: boolean; accepted?: boolean; inProgress?: boolean; action?: string };
  assert.equal(startBody.ok, true);
  assert.equal(startBody.accepted, true);
  assert.equal(startBody.inProgress, true);
  assert.equal(startBody.action, "start");

  // Concurrent start and stop are both refused with 409 while the lock is held.
  const dupStart = await post("api/live-run/start");
  assert.equal(dupStart.status, 409);
  const dupStop = await post("api/live-run/stop");
  assert.equal(dupStop.status, 409);
  assert.equal(calls, 1);

  // Status and stats polling report starting state while in progress.
  const midStatsRes = await fetch(new URL("api/live-run/stats", url), {
    headers: { "X-Noopolis-Token": token },
  });
  assert.equal(midStatsRes.status, 200);
  const midStats = (await midStatsRes.json()) as {
    run: { state: string; running: boolean; operation?: { action: string; state: string } };
  };
  assert.equal(midStats.run.state, "starting");
  assert.equal(midStats.run.running, false);
  assert.equal(midStats.run.operation?.action, "start");
  assert.equal(midStats.run.operation?.state, "in_progress");

  // Finish the background start operation and verify polling observes running + succeeded.
  assert.ok(pending.resolve);
  pending.resolve({ ok: true, running: true, message: "Started via Spawnfile CLI." });
  await new Promise((r) => setTimeout(r, 10));

  const afterStatsRes = await fetch(new URL("api/live-run/stats", url), {
    headers: { "X-Noopolis-Token": token },
  });
  const afterStats = (await afterStatsRes.json()) as {
    run: { state: string; running: boolean; operation?: { action: string; state: string; message: string } };
  };
  assert.equal(afterStats.run.state, "running");
  assert.equal(afterStats.run.running, true);
  assert.equal(afterStats.run.operation?.state, "succeeded");

  // Lock is released, so stop is accepted now.
  const stopRes = await post("api/live-run/stop");
  assert.equal(stopRes.status, 202);
  assert.ok(pending.resolve);
  pending.resolve({ ok: true, running: false, message: "Stopped via Spawnfile CLI." });
});

test("moltnet reports reachable only when its /healthz endpoint actually responds ok", async (t) => {
  const root = await tempFolder(t);
  let healthy = false;
  const mockMoltnet = http.createServer((req, res) => {
    if (req.url === "/healthz" && healthy) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end('{"ok":true}');
      return;
    }
    res.writeHead(503);
    res.end();
  });
  await new Promise<void>((resolve) => mockMoltnet.listen(0, "127.0.0.1", resolve));
  t.onTestFinished(() => new Promise<void>((resolve) => mockMoltnet.close(() => resolve())));
  const port = (mockMoltnet.address() as AddressInfo).port;
  const { writeFile } = await import("node:fs/promises");
  await writeFile(path.join(root, "Moltnet"), `version: moltnet.v1\nserver:\n  listen_addr: 127.0.0.1:${port}\n`);

  const { createDefaultProbes } = await import("./live-run-probes.ts");
  const realMoltnetProbe = createDefaultProbes().probeMoltnet;
  const { server, url, token } = await startNoopolis({
    folder: root,
    port: 0,
    liveRunProbes: stubProbes({
      async probeRun() {
        return { state: "running", running: true, detail: "Running" };
      },
      probeMoltnet: realMoltnetProbe,
    }),
  });
  t.onTestFinished(() => new Promise<void>((resolve) => server.close(() => resolve())));

  // Spawnfile reports running, but Moltnet /healthz returns 503 -> must NOT report reachable.
  const downRes = await fetch(new URL("api/live-run/stats", url), { headers: { "X-Noopolis-Token": token } });
  const down = (await downRes.json()) as { run: { running: boolean }; moltnet: { reachable: boolean; detail: string } };
  assert.equal(down.run.running, true);
  assert.equal(down.moltnet.reachable, false);
  assert.equal(down.moltnet.detail, "Offline");

  // Once Moltnet /healthz responds 200 -> reports reachable + Running.
  healthy = true;
  const upRes = await fetch(new URL("api/live-run/stats", url), { headers: { "X-Noopolis-Token": token } });
  const up = (await upRes.json()) as { moltnet: { reachable: boolean; detail: string } };
  assert.equal(up.moltnet.reachable, true);
  assert.equal(up.moltnet.detail, "Running");
});

test("POST /api/live-run/agent edits only model and runtime in the real root agent Spawnfile byte-for-byte", async (t) => {
  const { mkdir, writeFile, access } = await import("node:fs/promises");
  const root = await tempFolder(t);
  await writeFile(
    path.join(root, "Spawnfile"),
    [
      'spawnfile_version: "0.1"',
      "kind: team",
      "name: newsroom",
      "members:",
      "  - id: chief_editor",
      "    ref: ./agents/Chief_Folder_99/Spawnfile",
      "",
    ].join("\n"),
  );
  await mkdir(path.join(root, "agents", "Chief_Folder_99"), { recursive: true });
  await writeFile(path.join(root, "agents", "Chief_Folder_99", "AGENTS.md"), "# Chief\n");
  const originalAgentYaml = [
    "# Hand-edited agent manifest comment",
    'spawnfile_version: "0.1"',
    "kind: agent",
    "name: chief_editor",
    "description: Runs the desk # keep description comment",
    "runtime: openclaw # keep runtime comment",
    "workspace:",
    "  docs:",
    "    system: AGENTS.md",
    "  skills:",
    "    - fact-check",
    "    - copy-edit",
    "  resources:",
    "    - id: style-guide",
    "      kind: volume",
    "      source: ./style",
    "environment:",
    "  vars:",
    "    EDITION: morning",
    "execution:",
    "  sandbox:",
    "    mode: strict # keep sandbox comment",
    "  model:",
    "    primary:",
    "      provider: openai",
    "      name: gpt-4o",
    "      auth:",
    "        method: api_key",
    "    fallbacks:",
    "      - provider: anthropic",
    "        name: claude-haiku-4-5",
    "",
  ].join("\n");
  await writeFile(path.join(root, "agents", "Chief_Folder_99", "Spawnfile"), originalAgentYaml);

  // Even if a stale .noopolis/current.json exists, resolveProjectSpawnfileDir must prefer the real root Spawnfile.
  const staleSha = "a".repeat(64);
  await mkdir(path.join(root, ".noopolis", "revisions", staleSha), { recursive: true });
  await writeFile(path.join(root, ".noopolis", "revisions", staleSha, "Spawnfile"), 'spawnfile_version: "0.1"\nkind: team\nname: stale\nmembers: []\n');
  const currentJson = JSON.stringify({ format: "noopolis.folder.v1", revision: staleSha, draft: false }) + "\n";
  await writeFile(path.join(root, ".noopolis", "current.json"), currentJson);

  const { server, url, token } = await startNoopolis({ folder: root, port: 0, liveRunProbes: stubProbes() });
  t.onTestFinished(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const origin = url.replace(/\/$/, "");

  // Missing token -> 401.
  const noToken = await fetch(new URL("api/live-run/agent", url), {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ agentId: "chief-editor", runtime: "picoclaw" }),
  });
  assert.equal(noToken.status, 401);

  // Unknown agent -> 409 and untouched file.
  const missingAgent = await fetch(new URL("api/live-run/agent", url), {
    method: "POST",
    headers: { "X-Noopolis-Token": token, Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ agentId: "nobody", runtime: "picoclaw" }),
  });
  assert.equal(missingAgent.status, 409);
  assert.equal(await readFile(path.join(root, "agents", "Chief_Folder_99", "Spawnfile"), "utf8"), originalAgentYaml);

  // Targeted edit using the slug id ("chief-editor") updates the real custom-named folder file.
  const editRes = await fetch(new URL("api/live-run/agent", url), {
    method: "POST",
    headers: { "X-Noopolis-Token": token, Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({
      agentId: "chief-editor",
      runtime: "picoclaw",
      model: { provider: "anthropic", name: "claude-sonnet-4-5", auth: { method: "claude-code" } },
    }),
  });
  assert.equal(editRes.status, 200);
  const edited = (await editRes.json()) as { ok: boolean; file: string; runtime?: string };
  assert.equal(edited.ok, true);
  assert.equal(edited.file, "agents/Chief_Folder_99/Spawnfile");
  assert.equal(edited.runtime, "picoclaw");

  const updatedRaw = await readFile(path.join(root, "agents", "Chief_Folder_99", "Spawnfile"), "utf8");
  // Every untouched field and comment is preserved byte for byte.
  for (const preserved of [
    "# Hand-edited agent manifest comment",
    "description: Runs the desk # keep description comment",
    "runtime: picoclaw # keep runtime comment",
    "  skills:\n    - fact-check\n    - copy-edit",
    "  resources:\n    - id: style-guide\n      kind: volume\n      source: ./style",
    "environment:\n  vars:\n    EDITION: morning",
    "  sandbox:\n    mode: strict # keep sandbox comment",
    "    fallbacks:\n      - provider: anthropic\n        name: claude-haiku-4-5",
  ]) {
    assert.ok(updatedRaw.includes(preserved), `missing preserved text: ${preserved}\n--- got ---\n${updatedRaw}`);
  }
  const parsedUpdated = parse(updatedRaw) as {
    runtime?: string;
    execution?: { model?: { primary?: { provider?: string; name?: string; auth?: { method?: string } } } };
  };
  assert.equal(parsedUpdated.runtime, "picoclaw");
  assert.deepEqual(parsedUpdated.execution?.model?.primary, {
    provider: "anthropic",
    name: "claude-sonnet-4-5",
    auth: { method: "claude-code" },
  });

  // Folder name was not rewritten to slug, and .noopolis/current.json was not touched.
  await assert.rejects(access(path.join(root, "agents", "chief-editor")));
  assert.equal(await readFile(path.join(root, ".noopolis", "current.json"), "utf8"), currentJson);

  // resolveProjectSpawnfileDir prefers the real root Spawnfile over .noopolis/current.json.
  const { resolveProjectSpawnfileDir } = await import("./live-run-probes.ts");
  assert.equal(await resolveProjectSpawnfileDir(root), root);
});
