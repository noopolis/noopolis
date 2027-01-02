import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { runHeadlessSociety } from "../server/headless-run.ts";
import { reconstruct } from "./replay-session.ts";

test("a run without a provider replays to the same bytes, and only with its own settings", async t => {
  const root = await mkdtemp(join(tmpdir(), "replay-session-"));
  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  const target = "society/scene-covid-couple", outDir = join(root, "run");
  await runHeadlessSociety({ target, outDir, startMinute: 560, ticks: 12, simSecondsPerTick: 60, seed: "offline", model: { kind: "test" }, mindConfig: { deliberation: "s1" } });
  const settings = { "start-minute": "560", deliberation: "s1" };
  const { evidence } = await reconstruct(outDir, target, undefined, settings);
  expect(evidence).toMatchObject({ frames: 12, complete: true, commands: 0 });
  expect(evidence.events).toBeGreaterThan(0);
  await expect(reconstruct(outDir, target, undefined, { ...settings, deliberation: "s2" })).rejects.toThrow("settings");
});
