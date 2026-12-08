import assert from "node:assert/strict";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "vitest";
import { writeComposedRunState, type ComposedRunState } from "./composed-run-state.ts";
import { readWorldFrameLines, WORLD_FRAMES_RELATIVE_PATH } from "./composed-staging.ts";
import { newPumpContextForTest, pumpOnce, type PumpDeps } from "./composed-world-pump.ts";
import type { WorldEngine } from "./composed-world-engine.ts";
import { tempFolder } from "./live-run-test-support.ts";

const dynamicsRow = (tick: number): string => `${JSON.stringify({ version: "simfile.dynamics-run-frame.v1", tick, objects: [] })}\n`;

function fakeEngine(): WorldEngine {
  let tick = -1;
  return {
    get tick() { return tick; },
    done: false,
    simSecondsPerTick: 15,
    stepTo(target, limit = 400) {
      const frames = [];
      while (tick < target && frames.length < limit) { tick += 1; frames.push({ tick, agents: [{ id: "dam-guide", x: tick }] }); }
      return frames;
    },
  };
}

async function runFixture(t: Parameters<typeof tempFolder>[0]) {
  const root = await tempFolder(t);
  const outDir = path.join(root, ".noopolis", "runs", "r1");
  const staging = path.join(root, ".noopolis", "runs", ".r1.staging-a");
  await mkdir(path.join(staging, "raw"), { recursive: true });
  const state: ComposedRunState = {
    version: 1, pid: process.pid, startedAt: Date.now(), projectDir: root, simfilePath: path.join(root, "Simfile"),
    runId: "r1", supportRoot: path.join(root, ".noopolis", "composed-support", "r1"),
    journalPath: path.join(root, "j.json"), runOutDir: outDir, dockerContext: "default",
  };
  await writeComposedRunState(root, state);
  return { root, staging, state };
}

test("the pump steps the engine up to the run's dynamics ticks and writes one frame line per tick", async (t) => {
  const { root, staging, state } = await runFixture(t);
  const engine = fakeEngine();
  let clock = 1000;
  let opens = 0;
  const deps: PumpDeps = {
    openEngine: async () => { opens += 1; return engine; },
    now: () => clock,
    pidAlive: () => true,
    intervalMs: 10,
  };
  const ctx = newPumpContextForTest(root);
  const out = path.join(staging, WORLD_FRAMES_RELATIVE_PATH);

  assert.equal(await pumpOnce(ctx, state, deps), true);
  assert.equal(opens, 0, "no engine until the run ticks");

  await appendFile(path.join(staging, "raw", "frames.jsonl"), dynamicsRow(0) + dynamicsRow(1) + dynamicsRow(2));
  await pumpOnce(ctx, state, deps);
  assert.equal(opens, 1);
  assert.deepEqual((await readWorldFrameLines(out, 0)).lines.map((l) => l.tick), [0, 1, 2]);

  clock = 3000;
  await appendFile(path.join(staging, "raw", "frames.jsonl"), dynamicsRow(3) + dynamicsRow(4));
  await pumpOnce(ctx, state, deps);
  await pumpOnce(ctx, state, deps);
  const lines = (await readWorldFrameLines(out, 0)).lines;
  assert.deepEqual(lines.map((l) => l.tick), [0, 1, 2, 3, 4], "monotonic, no repeats");
  assert.equal(opens, 1);
  assert.equal(ctx.frameTick, 4);
  assert.equal(ctx.simTick, 4);
  assert.deepEqual(lines[4]?.frame, { tick: 4, agents: [{ id: "dam-guide", x: 4 }] });
  assert.ok(ctx.samples.length >= 2);
});

test("the pump stops when the run process is gone or has no state, and reports an engine that cannot open", async (t) => {
  const { root, staging, state } = await runFixture(t);
  await writeFile(path.join(staging, "raw", "frames.jsonl"), dynamicsRow(0));
  const failing: PumpDeps = {
    openEngine: async () => { throw new Error("no live-session.json"); },
    now: Date.now, pidAlive: () => true, intervalMs: 10,
  };
  const ctx = newPumpContextForTest(root);
  assert.equal(await pumpOnce(ctx, state, failing), true);
  assert.equal(ctx.error, "no live-session.json");
  await assert.rejects(readFile(path.join(staging, WORLD_FRAMES_RELATIVE_PATH)));
  assert.equal(await pumpOnce(ctx, state, { ...failing, pidAlive: () => false }), false);
  assert.equal(await pumpOnce(ctx, null, failing), false);
});

test("without a viewer trace the pump takes the world's tick from the phase journal and stops at terminal", async (t) => {
  const { root, staging, state } = await runFixture(t);
  const engine = fakeEngine();
  let clock = Date.parse("2026-12-08T07:00:10.000Z");
  const deps: PumpDeps = { openEngine: async () => engine, now: () => clock, pidAlive: () => true, intervalMs: 10 };
  const journal = (phases: Array<[string, string]>) => writeFile(state.journalPath, JSON.stringify({
    entries: phases.map(([phase, recorded_at], sequence) => ({ phase, recorded_at, sequence })),
  }));
  const ctx = newPumpContextForTest(root);
  const out = path.join(staging, WORLD_FRAMES_RELATIVE_PATH);

  await journal([["activated", "2026-12-08T07:00:08.000Z"]]);
  await pumpOnce(ctx, state, deps);
  assert.equal(ctx.simTick, -1, "no tick before the world's first tick");

  await journal([["activated", "2026-12-08T07:00:08.000Z"], ["tick_1", "2026-12-08T07:00:10.000Z"]]);
  await pumpOnce(ctx, state, deps);
  assert.equal(ctx.simTick, 1);
  clock += 4_200;
  await pumpOnce(ctx, state, deps);
  assert.equal(ctx.simTick, 5);
  assert.deepEqual((await readWorldFrameLines(out, 0)).lines.map((l) => l.tick), [0, 1, 2, 3, 4, 5]);

  await journal([["tick_1", "2026-12-08T07:00:10.000Z"], ["terminal", "2026-12-08T07:00:16.500Z"]]);
  clock += 60_000;
  await pumpOnce(ctx, state, deps);
  assert.equal(ctx.simTick, 7, "ticking stops when the world reaches its terminal tick");
});
