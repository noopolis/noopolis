import { describe, expect, it } from "vitest";
import { createMindRunConfig } from "../src/simulation/live/mind-run-config.ts";
import { runMindSociety } from "./mind-society-run.ts";

describe("mind society", () => {
  it("runs three agents on the bundled session, harness and Moltnet", async () => {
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
    expect(report.tick).toBe(2);
    expect(report.messages).toBeGreaterThan(0);
    expect(report.frames[1]).toMatchObject([{ actor: "kit", variable: "printed", value: 1 }]);
  });

  it.skipIf(process.env.NOOPOLIS_LIVE_MIND !== "1")("live smoke with the user's key", async () => {
    const key = process.env.NOOPOLIS_MIND_KEY ?? "";
    const provider = process.env.NOOPOLIS_MIND_PROVIDER ?? "";
    const model = process.env.NOOPOLIS_MIND_MODEL ?? "";
    if (!key || !provider || !model) throw Error("NOOPOLIS_MIND_KEY, NOOPOLIS_MIND_PROVIDER and NOOPOLIS_MIND_MODEL are required");
    const report = await runMindSociety({ live: true, key, provider, model });
    expect(report.layers.model).toBe("streamSimple");
    expect(report.tick).toBe(2);
    expect(report.messages).toBeGreaterThan(0);
  });
});
