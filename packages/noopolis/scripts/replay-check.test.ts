import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type TestContext } from "vitest";
import { WORLD_RECORD } from "@noopolis/builder/society";
import { recordRun } from "../server/headless-artifacts.ts";
import { comparisonInputs } from "../server/interaction-setting.ts";
import { compareRecordings } from "./compare-recordings.ts";
import { checkReplay, replaySource } from "./replay-check.ts";

const projectId = "example";
const settings = { startMinute: 300, beatTicks: 1, historyWakes: 4, actionFormat: "schema-v1", councilMode: "selective",
  simLatencyMs: 0, mindConfig: {} };
const command = { agent: "anne", tick: 0, kind: "verb", round: 1, verb: "wait", params: {} };
const lines = [command, { ...command, agent: "ben" }].map(x => JSON.stringify(x) + "\n").join("");

async function example(t: TestContext, count = 1, patch: { room?: string; scene?: number; events?: string; seed?: string; policy?: string } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "replay-check-"));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const policy = patch.policy ? { requestPolicy: patch.policy } : {};
  const comparison = comparisonInputs({ id: projectId, n: patch.scene ?? 0 }, { ...settings, ...policy });
  const model = { ...policy, source: "endpoint", model: "local", actionFormat: "schema-v1" } as const;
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

test("distinguish concurrent ordering, a changed body frame and an actual change in a person's choice", async t => {
  const base = await example(t, 2);
  const swap = lines.trim().split("\n").reverse().join("\n") + "\n";
  const both = await compareRecordings(base, await example(t, 2, { events: swap, room: "other" }));
  expect(both).toMatchObject({ world: { common: 0, left: 3, right: 3 }, frames: { common: 0, different: 2 },
    actions: { people: 2, changed: 0, first: null } });
  const one = await compareRecordings(base, await example(t, 2, { events: lines.split("\n")[0] + "\n" }));
  expect(one.actions).toMatchObject({ changed: 1, first: { left: { event: 2, tick: 0 }, right: null } });
  expect(JSON.stringify(one)).not.toMatch(/anne|ben|hall|other/);
});

test("report a different observation before a changed argument without printing either", async t => {
  const create = (text: string, item: string) => example(t, 1, { events: [
    { kind: "wake", tick: 0, agent: "anne", text }, { ...command, verb: "take", params: { item }, ok: true },
  ].map(e => JSON.stringify(e) + "\n").join("") });
  const a = await create("private", "secret");
  const diff = await compareRecordings(a, await create("changed context", "money"));
  expect(diff).toMatchObject({ observations: { changed: 1 }, frames: { common: 1, different: 0 },
    actions: { changed: 1, first: { fields: ["params"], sameWakeText: false, left: { event: 2, tick: 0 } } } });
  expect(JSON.stringify(diff)).not.toMatch(/anne|private|secret|money|changed context/);
  const same = await compareRecordings(a, await create("private", "different"));
  expect(same.actions.first?.sameWakeText).toBe(true);
});

test("compare only matched intervals and check the sealed tail even on a prefix", async t => {
  const short = await example(t), long = await example(t, 2);
  await expect(compareRecordings(short, long)).rejects.toThrow("window");
  await expect(compareRecordings(short, await example(t, 1, { seed: "another" }))).rejects.toThrow("seed");
  await expect(compareRecordings(short, long, 1)).resolves.toMatchObject({ ticks: 1, same: true });
  await writeFile(join(long, WORLD_RECORD), lines);
  await expect(compareRecordings(short, long, 1)).rejects.toThrow("manifest");
});

test("show missing inputs and a changed schedule even if the observed words match", async t => {
  const scheduled = (delaySec: number) => example(t, 1, { events: [
    { kind: "wake", tick: 0, agent: "anne", text: "morning", timing: { source: "pause", delaySec } },
    { kind: "decided", tick: 0, agent: "anne" }, { ...command, ok: true },
    { kind: "wake", tick: 0, agent: "ben" },
  ].map(e => JSON.stringify(e) + "\n").join("") });
  const report = await compareRecordings(await scheduled(15), await scheduled(20));
  expect(report.observations).toMatchObject({ first: { fields: ["timing"] }, left: { rows: 2, incomplete: 1 } });
  expect(report.actions).toMatchObject({ changed: 0, right: { rows: 1, incomplete: 0 } });
  const missing = await compareRecordings(await example(t), await scheduled(15));
  expect(missing.actions.left.incomplete).toBe(2);
  expect(missing.actions.first?.sameWakeText).toBeNull();
});

test("controlled scheduling survives recording and cannot silently match an ordinary run", async t => {
  const controlled = await example(t, 1, { policy: "serial-seeded-v1" });
  const source = await replaySource(controlled);
  expect(source.requestPolicy).toBe("serial-seeded-v1");
  expect(source.key).not.toBe((await replaySource(await example(t))).key);
  await expect(replaySource(await example(t, 1, { policy: "unknown" }))).rejects.toThrow("scheduling");
});
