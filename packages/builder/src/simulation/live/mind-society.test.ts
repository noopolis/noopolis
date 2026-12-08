import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { createMindRunConfig } from "./mind-run-config.ts";
const run = promisify(execFile);

describe("mind society", () => {
  it("runs three agents on the real session, Moltnet and tools", async () => {
    const config = createMindRunConfig("faux-1");
    config.setKey("sk-test-secret-do-not-log");
    expect(JSON.stringify(config.snapshot())).not.toContain("sk-test-secret");
    const tsx = "/Users/apresmoi/Documents/noopolis-org/daimon/.worktrees/pi-browser-session/node_modules/tsx/dist/esm/index.mjs";
    const { stdout } = await run(process.execPath, ["--import", tsx, "packages/builder/scripts/mind-society-run.ts"], {
      cwd: new URL("../../../../../", import.meta.url).pathname,
      timeout: 60_000,
    });
    const report = JSON.parse(stdout) as { ok: boolean; layers: Record<string, string>; tick: number; messages: number; frames: unknown[][] };
    expect(report.ok).toBe(true);
    expect(report.layers).toEqual({
      session: "PiBrowserSession", moltnet: "memoryTransport", harness: "createPiBrowserMind", tools: "createBrowserMoltnetTools", model: "fake-stream",
    });
    expect(report.tick).toBe(2);
    expect(report.messages).toBeGreaterThan(0);
    expect(report.frames[1]).toMatchObject([{ actor: "kit", variable: "printed", value: 1 }]);
  });

  it.skipIf(process.env.NOOPOLIS_LIVE_MIND !== "1")("live smoke with the user's key", () => {
    throw Error("Opt-in only. This test must not run unless NOOPOLIS_LIVE_MIND=1.");
  });
});
