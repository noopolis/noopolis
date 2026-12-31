import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type TestContext } from "vitest";
import { WORLD_RECORD } from "@noopolis/builder/society";
import { recordRun } from "../server/headless-artifacts.ts";
import { comparisonInputs } from "../server/interaction-setting.ts";
import { checkReplay, replaySource } from "./replay-check.ts";

const projectId = "example";
const settings = { startMinute: 300, beatTicks: 1, historyWakes: 4, actionFormat: "schema-v1", councilMode: "selective",
  simLatencyMs: 0, mindConfig: {} };
const command = { agent: "anne", tick: 0, kind: "verb", round: 1, verb: "wait", params: {} };
const lines = [command, { ...command, agent: "ben" }].map(x => JSON.stringify(x) + "\n").join("");

async function example(t: TestContext, count = 1, patch: { room?: string; scene?: number; events?: string; seed?: string } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "replay-check-"));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const comparison = comparisonInputs({ id: projectId, n: patch.scene ?? 0 }, settings);
  const model = { source: "endpoint", model: "local", actionFormat: "schema-v1" } as const;
  await recordRun(dir, false, { projectId, comparison, simSecondsPerTick: 2, seed: patch.seed ?? "trial", model, createdAt: "local" },
    async append => {
      for (let tick = 0; tick < count; tick++)
        await append(JSON.stringify({ tick, frame: { tick, agents: [{ id: "anne", place: patch.room ?? "hall" }] } }) + "\n");
      const later = count > 1 ? JSON.stringify({ ...command, round: 3, tick: 1 }) + "\n" : "";
      return [{ path: WORLD_RECORD, text: (patch.events ?? lines) + later }];
    });
  return dir;
}

test("a sealed prefix includes every event of its last tick and verifies the full source first", async t => {
  const dir = await example(t, 2), prefix = await replaySource(dir, 1);
  expect(await checkReplay(prefix, await example(t))).toEqual({ events: 2, frames: 1, complete: false });
  expect(await checkReplay(await replaySource(dir), await example(t, 2))).toEqual({ events: 3, frames: 2, complete: true });
  await expect(checkReplay(prefix, await example(t, 2))).rejects.toThrow("window");
  await writeFile(join(dir, WORLD_RECORD), lines);
  await expect(replaySource(dir, 1)).rejects.toThrow("differs from the manifest");
});

test("reject a matching event count with different order, frame, scene or seed", async t => {
  const source = await replaySource(await example(t));
  await expect(checkReplay(source, await example(t, 1, { events: lines.replaceAll("\n", "\r\n") }))).rejects.toThrow();
  const swap = lines.trim().split("\n").reverse().join("\n") + "\n";
  await expect(checkReplay(source, await example(t, 1, { events: swap }))).rejects.toThrow("row 1");
  await expect(checkReplay(source, await example(t, 1, { room: "shop" }))).rejects.toThrow("row 1");
  for (const patch of [{ scene: 1 }, { seed: "other" }])
    await expect(checkReplay(source, await example(t, 1, patch))).rejects.toThrow("scene");
});
