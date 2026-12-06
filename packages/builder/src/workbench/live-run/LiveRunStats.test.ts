import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "vitest";
import { LiveRunStats } from "./LiveRunStats.tsx";

const localMachineStats = {
  cpuPercent: 42,
  memoryUsedBytes: 12 * 1024 ** 3,
  memoryTotalBytes: 36 * 1024 ** 3,
  containers: { available: true, running: 2, total: 5 },
  sampledAt: 1700000000000,
  run: { state: "stopped" as const, running: false, detail: "Stopped" },
  moltnet: { reachable: false, probed: true, address: "127.0.0.1:8787", detail: "Offline" },
};

const activePreview = {
  projectId: "demo",
  active: true,
  tick: 10,
  tickRate: 2.0,
  agentsAwake: 60,
  agentsTotal: 63,
  simTime: "09:15",
  phase: "morning",
  updatedAt: 1700000000000,
};

test("LiveRunStats separates This Mac host stats from Browser preview and probes Moltnet honestly", () => {
  // 1. Spawnfile stopped, browser preview active: clearly separated into "This Mac" and "Browser preview".
  const stoppedHtml = renderToStaticMarkup(createElement(LiveRunStats, {
    rooms: [{ teamId: "desk", network: "press", room: "bulletin", visibility: "public", publicRead: true, writePolicy: "members", members: ["ada"] }],
    targetName: "This Mac",
    isLocalTarget: true,
    machineStats: localMachineStats,
    sessionStats: activePreview,
    runState: localMachineStats.run,
    moltnet: localMachineStats.moltnet,
  }));
  assert.match(stoppedHtml, /data-testid="live-run-host-stats"/);
  assert.match(stoppedHtml, /data-testid="live-run-preview-stats"/);
  assert.match(stoppedHtml, /This Mac/);
  assert.match(stoppedHtml, /Browser preview/);
  // Host block contains CPU, Memory, Containers, Spawnfile, and NOT "Agents awake".
  const hostStart = stoppedHtml.indexOf('data-testid="live-run-host-stats"');
  const previewStart = stoppedHtml.indexOf('data-testid="live-run-preview-stats"');
  assert.ok(hostStart > 0 && previewStart > hostStart);
  const hostChunk = stoppedHtml.slice(hostStart, previewStart);
  const previewChunk = stoppedHtml.slice(previewStart);
  assert.match(hostChunk, /42%/);
  assert.match(hostChunk, /12\.0 \/ 36\.0 GB/);
  assert.match(hostChunk, /2 \/ 5 up/);
  assert.match(hostChunk, /Stopped/);
  assert.doesNotMatch(hostChunk, /Agents awake/);
  assert.match(previewChunk, /2\.0 \/ s/);
  assert.match(previewChunk, /60 \/ 63/);
  assert.match(previewChunk, /09:15/);

  // 2. Spawnfile running, but Moltnet NOT probed reachable -> Moltnet must NOT say Running.
  const runningNoMoltnetHtml = renderToStaticMarkup(createElement(LiveRunStats, {
    rooms: [],
    targetName: "This Mac",
    isLocalTarget: true,
    machineStats: { ...localMachineStats, run: { state: "running", running: true, detail: "Running" } },
    sessionStats: activePreview,
    runState: { state: "running", running: true, detail: "Running" },
    moltnet: { reachable: false, probed: true, address: "127.0.0.1:8787", detail: "Offline" },
  }));
  const moltnetSection = runningNoMoltnetHtml.slice(0, runningNoMoltnetHtml.indexOf('data-testid="live-run-host-stats"'));
  assert.doesNotMatch(moltnetSection, /Running/);
  assert.match(moltnetSection, /Offline/);

  // 3. Moltnet actually probed reachable -> Moltnet says Running.
  const reachableMoltnetHtml = renderToStaticMarkup(createElement(LiveRunStats, {
    rooms: [],
    targetName: "This Mac",
    isLocalTarget: true,
    machineStats: localMachineStats,
    sessionStats: activePreview,
    runState: localMachineStats.run,
    moltnet: { reachable: true, probed: true, address: "127.0.0.1:8787", detail: "Running" },
  }));
  const reachableSection = reachableMoltnetHtml.slice(0, reachableMoltnetHtml.indexOf('data-testid="live-run-host-stats"'));
  assert.match(reachableSection, /Running/);

  // 4. Remote target selected: must NOT show This Mac's CPU, memory, or container counts.
  const remoteHtml = renderToStaticMarkup(createElement(LiveRunStats, {
    rooms: [],
    targetName: "Studio GPU",
    isLocalTarget: false,
    machineStats: localMachineStats,
    sessionStats: activePreview,
    runState: { state: "running", running: true, detail: "Running" },
    moltnet: { reachable: true, probed: true, address: "127.0.0.1:8787", detail: "Running" },
  }));
  const remoteHostStart = remoteHtml.indexOf('data-testid="live-run-host-stats"');
  const remotePreviewStart = remoteHtml.indexOf('data-testid="live-run-preview-stats"');
  const remoteHostChunk = remoteHtml.slice(remoteHostStart, remotePreviewStart);
  assert.doesNotMatch(remoteHostChunk, /42%/);
  assert.doesNotMatch(remoteHostChunk, /12\.0 \/ 36\.0 GB/);
  assert.doesNotMatch(remoteHostChunk, /2 \/ 5 up/);
  assert.match(remoteHostChunk, /later slice/i);
});
