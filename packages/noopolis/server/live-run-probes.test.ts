import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import http from "node:http";
import net, { type AddressInfo } from "node:net";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import { writeComposedRunState } from "./composed-run-state.ts";
import { createDefaultProbes } from "./live-run-probes.ts";
import { stubProbes, tempFolder } from "./live-run-test-support.ts";
import { startNoopolis } from "./server.ts";

const CLI_ENTRY = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "bin", "noopolis.ts");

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
  await writeFile(path.join(root, "Moltnet"), `version: moltnet.v1\nserver:\n  listen_addr: 127.0.0.1:${port}\n`);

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

test("Moltnet /healthz probe rejects redirects without following, rejects invalid ports, and cancels response body", async (t) => {
  const realMoltnetProbe = createDefaultProbes().probeMoltnet;

  // 1. Rejects ports 0 and above 65535 before issuing any fetch.
  for (const invalidPort of ["0", "65536", "99999"]) {
    const root = await tempFolder(t);
    await writeFile(path.join(root, "Moltnet"), `version: moltnet.v1\nserver:\n  listen_addr: 127.0.0.1:${invalidPort}\n`);
    const result = await realMoltnetProbe(root);
    assert.equal(result.probed, false, `port ${invalidPort} must not be probed`);
    assert.equal(result.reachable, false);
    assert.equal(result.address, undefined);
  }

  // 2. Does not follow 3xx redirects and treats 3xx as unhealthy.
  let targetHits = 0;
  const targetServer = http.createServer((_req, res) => {
    targetHits += 1;
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end('{"ok":true}');
  });
  await new Promise<void>((resolve) => targetServer.listen(0, "127.0.0.1", resolve));
  t.onTestFinished(() => new Promise<void>((resolve) => {
    targetServer.closeAllConnections();
    targetServer.close(() => resolve());
  }));
  const targetPort = (targetServer.address() as AddressInfo).port;

  const redirectServer = http.createServer((_req, res) => {
    res.writeHead(302, { Location: `http://127.0.0.1:${targetPort}/healthz` });
    res.end();
  });
  await new Promise<void>((resolve) => redirectServer.listen(0, "127.0.0.1", resolve));
  t.onTestFinished(() => new Promise<void>((resolve) => {
    redirectServer.closeAllConnections();
    redirectServer.close(() => resolve());
  }));
  const redirectPort = (redirectServer.address() as AddressInfo).port;

  const redirectRoot = await tempFolder(t);
  await writeFile(path.join(redirectRoot, "Moltnet"), `version: moltnet.v1\nserver:\n  listen_addr: 127.0.0.1:${redirectPort}\n`);
  const redirectResult = await realMoltnetProbe(redirectRoot);
  assert.equal(redirectResult.probed, true);
  assert.equal(redirectResult.reachable, false);
  assert.equal(redirectResult.detail, "Offline");
  assert.equal(targetHits, 0, "redirect target must never be requested");

  // 3. Cancels the response body so streaming responses do not linger open.
  let streamClosed = false;
  let resolveClosed: (() => void) | null = null;
  const closedPromise = new Promise<void>((resolve) => {
    resolveClosed = resolve;
  });
  const streamServer = http.createServer((_req, res) => {
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.write("ok\n");
    res.on("close", () => {
      streamClosed = true;
      resolveClosed?.();
    });
  });
  await new Promise<void>((resolve) => streamServer.listen(0, "127.0.0.1", resolve));
  t.onTestFinished(() => new Promise<void>((resolve) => {
    streamServer.closeAllConnections();
    streamServer.close(() => resolve());
  }));
  const streamPort = (streamServer.address() as AddressInfo).port;

  const streamRoot = await tempFolder(t);
  await writeFile(path.join(streamRoot, "Moltnet"), `version: moltnet.v1\nserver:\n  listen_addr: 127.0.0.1:${streamPort}\n`);
  const streamResult = await realMoltnetProbe(streamRoot);
  assert.equal(streamResult.reachable, true);
  await Promise.race([
    closedPromise,
    new Promise<void>((resolve) => setTimeout(resolve, 300)),
  ]);
  assert.equal(streamClosed, true, "probe must cancel response body promptly");
});

test("probeRun parses real spawnfile.status.v1 deployments array including exit code 1 with live units", async (t) => {
  const root = await tempFolder(t);
  const binDir = await tempFolder(t);
  await writeFile(path.join(root, "Spawnfile"), 'spawnfile_version: "0.1"\nkind: agent\nname: desk\nruntime: openclaw\n');
  await writeFile(path.join(root, "Simfile"), 'simfile_version: "0.2"\nname: desk\nspawnfile: ./Spawnfile\n');
  // A composed run whose simfile process is alive and whose journal reached organization_ready.
  await writeComposedRunState(root, {
    version: 1, pid: process.pid, startedAt: Date.now(), projectDir: root, simfilePath: path.join(root, "Simfile"),
    runId: "probe", supportRoot: path.join(root, ".noopolis", "support"), journalPath: path.join(root, "none.json"),
    runOutDir: path.join(root, ".noopolis", "runs", "probe"), dockerContext: "default", organizationReady: true,
  });

  const statusPayloadPath = path.join(binDir, "status.json");
  const statusExitPath = path.join(binDir, "exit.txt");
  const fakeSpawnfile = path.join(binDir, "spawnfile");
  await writeFile(
    fakeSpawnfile,
    [
      "#!/bin/sh",
      `cat "${statusPayloadPath}"`,
      `exit "$(cat "${statusExitPath}")"`,
      "",
    ].join("\n"),
  );
  await chmod(fakeSpawnfile, 0o755);

  const origPath = process.env["PATH"] ?? "";
  process.env["PATH"] = `${binDir}${path.delimiter}${origPath}`;
  t.onTestFinished(() => {
    process.env["PATH"] = origPath;
  });

  const probeRun = createDefaultProbes().probeRun;

  // Running deployment in spawnfile.status.v1 schema -> Running.
  await writeFile(
    statusPayloadPath,
    JSON.stringify({
      version: "spawnfile.status.v1",
      live: { requested: true, context: null, deploymentName: null, logs: false, recover: false },
      deployments: [
        {
          name: "local",
          target: "docker host",
          units: [
            {
              id: "desk",
              kind: "container",
              live: { checked: true, exists: true, running: true, status: "running", severity: "ok", message: "running" },
            },
          ],
        },
      ],
      observations: [{ key: "network.reachable", severity: "ok", source: "network", subject: "network:main", message: "ok" }],
    }),
  );
  await writeFile(statusExitPath, "0");
  const runningState = await probeRun(root, true);
  assert.equal(runningState.running, true);
  assert.equal(runningState.state, "running");
  assert.equal(runningState.detail, "Running");
  assert.equal(runningState.organizationReady, true);

  // Exit code 1 (e.g. Moltnet unreachable error) while container unit is still running -> still Running, Moltnet Offline.
  await writeFile(
    statusPayloadPath,
    JSON.stringify({
      version: "spawnfile.status.v1",
      live: { requested: true, context: null, deploymentName: null, logs: false, recover: false },
      deployments: [
        {
          name: "local",
          target: "docker host",
          units: [
            {
              id: "desk",
              kind: "container",
              live: { checked: true, exists: true, running: true, status: "running", severity: "ok", message: "running" },
            },
          ],
        },
      ],
      observations: [{ key: "network.reachable", severity: "error", source: "network", subject: "network:main", message: "offline" }],
    }),
  );
  await writeFile(statusExitPath, "1");
  const degradedState = await probeRun(root, true);
  assert.equal(degradedState.running, true);
  assert.equal(degradedState.state, "running");

  // A composed run whose process has ended is Stopped, whatever the units say.
  await writeComposedRunState(root, {
    version: 1, pid: 2 ** 22 + 12345, startedAt: Date.now(), projectDir: root, simfilePath: path.join(root, "Simfile"),
    runId: "probe", supportRoot: path.join(root, ".noopolis", "support"), journalPath: path.join(root, "none.json"),
    runOutDir: path.join(root, ".noopolis", "runs", "probe"), dockerContext: "default", organizationReady: true,
  });
  const stoppedState = await probeRun(root, true);
  assert.equal(stoppedState.running, false);
  assert.equal(stoppedState.state, "stopped");
});

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

test("SIGTERM kills in-flight simfile child processes and closes keep-alive sockets promptly", async (t) => {
  const root = await tempFolder(t);
  const binDir = await tempFolder(t);
  await mkdir(path.join(root, "agents"), { recursive: true });
  await writeFile(path.join(root, "Spawnfile"), 'spawnfile_version: "0.1"\nkind: agent\nname: desk\nruntime: openclaw\n');

  const pidFile = path.join(binDir, "spawnfile-up.pid");
  await writeFile(path.join(root, "Simfile"), 'simfile_version: "0.2"\nname: desk\nspawnfile: ./Spawnfile\n');
  const fakeSpawnfile = path.join(binDir, "spawnfile");
  await writeFile(fakeSpawnfile, ["#!/bin/sh", 'if [ "$1" = "--version" ]; then echo "0.2.0"; exit 0; fi', 'echo "{}"', "exit 0", ""].join("\n"));
  await chmod(fakeSpawnfile, 0o755);
  const fakeSimfile = path.join(binDir, "simfile");
  await writeFile(
    fakeSimfile,
    [
      "#!/bin/sh",
      'if [ "$1" = "--version" ]; then echo "0.2.0"; exit 0; fi',
      'if [ "$1" = "run" ]; then',
      // A background grandchild: only a process-group kill reaches it.
      "  sleep 30 &",
      `  echo $! > "${pidFile}"`,
      "  wait",
      "fi",
      "exit 0",
      "",
    ].join("\n"),
  );
  await chmod(fakeSimfile, 0o755);

  const cli = spawn(
    process.execPath,
    ["--conditions=noopolis-source", CLI_ENTRY, root, "--port", "55778"],
    {
      env: { ...process.env, PATH: `${binDir}${path.delimiter}${process.env["PATH"] ?? ""}` },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let childPid: number | null = null;
  t.onTestFinished(() => {
    try { cli.kill("SIGKILL"); } catch { /* already gone */ }
    if (childPid && pidAlive(childPid)) {
      try { process.kill(childPid, "SIGKILL"); } catch { /* already gone */ }
    }
  });

  // Wait for launcher URL on stdout.
  let stdout = "";
  const url = await new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`CLI failed to start. stdout=${stdout}`)), 8000);
    cli.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
      const match = /Noopolis URL:\s+(http:\/\/127\.0\.0\.1:\d+\/)/.exec(stdout);
      if (match?.[1]) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    });
    cli.once("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`CLI exited early with code ${code}`));
    });
  });

  // Read session token from the served HTML.
  const html = await (await fetch(url)).text();
  const tokenMatch = /<meta name="noopolis-token" content="([^"]+)">/.exec(html);
  assert.ok(tokenMatch?.[1], "served page includes session token");
  const token = tokenMatch[1];

  // Hold an idle HTTP/1.1 keep-alive TCP socket open against the server.
  const port = Number(new URL(url).port);
  const keepAliveSocket = net.createConnection({ host: "127.0.0.1", port });
  t.onTestFinished(() => { keepAliveSocket.destroy(); });
  await new Promise<void>((resolve, reject) => {
    keepAliveSocket.once("connect", () => {
      keepAliveSocket.write(`GET /api/workspace HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nX-Noopolis-Token: ${token}\r\nConnection: keep-alive\r\n\r\n`);
    });
    keepAliveSocket.once("data", () => resolve());
    keepAliveSocket.once("error", reject);
  });

  // Start an in-flight `simfile run` child process.
  const startRes = await fetch(new URL("api/live-run/start", url), {
    method: "POST",
    headers: {
      "X-Noopolis-Token": token,
      Origin: url.replace(/\/$/, ""),
      "Content-Type": "application/json",
    },
    body: "{}",
  });
  assert.equal(startRes.status, 202);

  // Wait for the fake simfile run process to record its PID.
  const deadline = Date.now() + 3000;
  while (Date.now() < deadline) {
    const raw = await readFile(pidFile, "utf8").catch(() => "");
    if (raw.trim()) {
      childPid = Number(raw.trim());
      break;
    }
    await new Promise((r) => setTimeout(r, 25));
  }
  assert.ok(childPid && pidAlive(childPid), "simfile run child should be running");

  // Send SIGTERM to the launcher: it must close keep-alive sockets and kill the child promptly.
  const exitPromise = new Promise<number | null>((resolve) => cli.once("exit", (code) => resolve(code)));
  cli.kill("SIGTERM");
  const exitCode = await Promise.race([
    exitPromise,
    new Promise<"timeout">((resolve) => setTimeout(() => resolve("timeout"), 1500)),
  ]);
  assert.equal(exitCode, 0, "CLI must shut down cleanly despite open keep-alive socket");

  const killDeadline = Date.now() + 1500;
  while (Date.now() < killDeadline && pidAlive(childPid)) {
    await new Promise((r) => setTimeout(r, 25));
  }
  assert.equal(pidAlive(childPid), false, "in-flight simfile child must be killed on SIGTERM");
});
