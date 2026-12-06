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
