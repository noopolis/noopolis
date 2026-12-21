import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "vitest";
import { parseRumorConfig, rumorEventHash, rumorHash, runRumor, type RumorRecording } from "@noopolis/model";
import { recordRumor } from "./rumor-record.ts";

test("the recorder gives each listener only prior information and replays without a client", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "rumor-test-"));
  const config = parseRumorConfig({ k: "recorded", days: 1, chat: "group" });
  try {
    let calls = 0;
    await recordRumor(dir, config, "seed-1", "fixture", async (prompt, phase) => {
      calls++;
      if (phase === "eligible") assert.match(prompt[1]?.content ?? "", /dice: «Queda poco papel en el Día»/u);
      return { input: 10, output: 5, action: { believe: false, repeat: phase === "plant", line: "Queda poco papel en el Día" } };
    });
    const data = JSON.parse(await readFile(path.join(dir, "recording.json"), "utf8")) as {
      eventHash: string; tape: RumorRecording; stats: { calls: number; input: number; output: number };
    };
    assert.ok(calls > 3);
    assert.equal(calls, data.stats.calls);
    assert.equal(calls * 10, data.stats.input);
    assert.equal(calls * 5, data.stats.output);
    for (const row of (await readFile(path.join(dir, "calls.jsonl"), "utf8")).trim().split("\n")) {
      const entry = JSON.parse(row) as { prompt: unknown; promptHash: string };
      assert.equal(rumorHash(entry.prompt), entry.promptHash);
    }
    const { events } = runRumor(config, "seed-1", data.tape);
    assert.equal(rumorEventHash(events), data.eventHash);
    assert.equal(events.filter((e) => e.kind === "rumor.adopt").length, 0);
    await assert.rejects(recordRumor(dir, config, "seed-1", "fixture", async () => assert.fail()), /new output/u);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
