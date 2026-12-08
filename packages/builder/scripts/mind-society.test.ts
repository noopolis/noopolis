import { describe, expect, it } from "vitest";
import { createMindRunConfig } from "../src/simulation/live/index.ts";
import { runMindSociety } from "./mind-society-run.ts";

describe("mind society", () => {
  it("runs three agents on the bundled session, harness and Moltnet while the clock runs on", async () => {
    const config = createMindRunConfig("faux-1");
    config.setKey("sk-test-secret-do-not-log");
    expect(JSON.stringify(config.snapshot())).not.toContain("sk-test-secret");
    const report = await runMindSociety({ live: false, key: config.keyForWorker() });
    expect(report.ok).toBe(true);
    expect(report.layers).toMatchObject({
      session: "PiBrowserSession",
      moltnet: "memoryTransport",
      harness: "createPiBrowserMind",
      model: "fake-stream",
    });
    expect(report.provenance.map((source) => source.commit).every((commit) => commit === null || /^[0-9a-f]{40}$/.test(commit))).toBe(true);
    expect(report.decisions).toEqual([
      { decision_id: "mara-speak", agent: "mara", asked: 0, applied: 3 },
      { decision_id: "kit-act", agent: "kit", asked: 3, applied: 5 },
    ]);
    expect(report.tick).toBe(6);
    expect(report.messages).toBeGreaterThan(0);
    expect(report.frames[5]).toMatchObject([{ actor: "kit", variable: "printed", value: 1 }]);
  });

  it("holds the clock for each mind only when the run waits for agents", async () => {
    const report = await runMindSociety({ live: false, key: "sk-test", wait: true });
    expect(report.decisions.map(({ asked, applied }) => [asked, applied])).toEqual([[0, 0], [1, 1]]);
    expect(report.tick).toBe(2);
    expect(report.frames[1]).toMatchObject([{ actor: "kit", variable: "printed", value: 1 }]);
  });

  it.skipIf(process.env.NOOPOLIS_LIVE_MIND !== "1")("live smoke with the user's key", async () => {
    const key = process.env.NOOPOLIS_MIND_KEY ?? "";
    const provider = process.env.NOOPOLIS_MIND_PROVIDER ?? "";
    const model = process.env.NOOPOLIS_MIND_MODEL ?? "";
    if (!key || !provider || !model) throw Error("NOOPOLIS_MIND_KEY, NOOPOLIS_MIND_PROVIDER and NOOPOLIS_MIND_MODEL are required");
    const report = await runMindSociety({ live: true, key, provider, model });
    expect(report.layers.model).toBe("streamSimple");
    expect(report.decisions).toHaveLength(2);
    expect(report.messages).toBeGreaterThan(0);
  });
});
