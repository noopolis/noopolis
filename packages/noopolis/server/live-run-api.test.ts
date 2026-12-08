import assert from "node:assert/strict";
import type { IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "vitest";
import { RUN_TARGETS_FORMAT } from "@noopolis/model";
import { hasValidToken } from "./live-run-api.ts";
import { rawRequest, stubProbes, tempFolder } from "./live-run-test-support.ts";
import { startNoopolis, validHost } from "./server.ts";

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

test("start and stop return asynchronously with 202, report progress via polling, and refuse concurrent operations", async (t) => {
  const root = await tempFolder(t);
  const pending: { resolve: ((value: { ok: boolean; running: boolean; message: string }) => void) | null } = { resolve: null };
  let running = false;
  let calls = 0;
  const probes = stubProbes({
    async detectClis() {
      return {
        spawnfile: { installed: true, version: "0.2.0", installCommand: "npm install -g spawnfile" },
        simfile: { installed: true, version: "0.0.3" },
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

test("concurrent start and stop POSTs take the operation lock synchronously before awaiting probes", async (t) => {
  const root = await tempFolder(t);
  const cliGateResolvers: (() => void)[] = [];
  let cliProbeStarted: (() => void) | null = null;
  const probeEntered = new Promise<void>((resolve) => {
    cliProbeStarted = resolve;
  });
  let controlCalls = 0;
  const finishControl: (() => void)[] = [];
  const probes = stubProbes({
    async detectClis() {
      cliProbeStarted?.();
      await new Promise<void>((resolve) => {
        cliGateResolvers.push(resolve);
      });
      return {
        spawnfile: { installed: true, version: "0.2.0", installCommand: "npm install -g spawnfile" },
        simfile: { installed: true, version: "0.0.3" },
      };
    },
    controlRun() {
      controlCalls += 1;
      return new Promise((resolve) => {
        finishControl.push(() => resolve({ ok: true, running: true, message: "Started." }));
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

  // Fire two concurrent POSTs while the first request is still awaiting readEnvironment().
  const firstPromise = post("api/live-run/start");
  await probeEntered;
  const secondPromise = post("api/live-run/stop");
  await new Promise((r) => setTimeout(r, 15));
  for (const release of cliGateResolvers) release();

  const [first, second] = await Promise.all([firstPromise, secondPromise]);
  assert.deepEqual([first.status, second.status].sort(), [202, 409]);
  assert.equal(controlCalls, 1, "only one overlapping spawnfile operation may spawn");
  for (const done of finishControl) done();
});
