import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "vitest";
import { createDefaultProbes } from "./live-run-probes.ts";
import { stubProbes, tempFolder } from "./live-run-test-support.ts";
import { startNoopolis } from "./server.ts";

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
