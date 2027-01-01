import { availableParallelism } from "node:os";
import { mergeConfig } from "vitest/config";
import { ShardByTime } from "./scripts/shard-by-time.ts";
import base from "./vitest.config.ts";

// The browser tests launch headless Chrome through this Playwright package; without it they skip.
process.env.NOOPOLIS_PLAYWRIGHT ||= "playwright-core";

// Every browser test file runs its own Chrome (browser, GPU and renderer processes). One file per core
// starved them on an 18-core Mac: page loads passed five seconds under 4x CPU throttling. Half the cores
// keeps the suite as fast (62 s plain, 83 s throttled, against 55 to 62 s and 103 s) without the timeouts.
// One file less leaves room for Vitest and the Node-side tests. On a 4-core runner without a GPU that means one
// file at a time: two Chromes drawing WebGL in software took 868 s there with the slowest tests at 90 to 96% of
// their limits, against 793 s and at most 46% one at a time (a CI-speed container, 4 cores at a 1.6 CPU quota).
const softwareGl = !!process.env.NOOPOLIS_SWIFTSHADER && !process.env.NOOPOLIS_GPU;
// Software graphics takes seconds for a frame of the detailed look, which pages open in by default. A test that is not
// about that look opens in the plain one there; manifest-browser.test.ts still opens every engine in the default.
if (softwareGl) process.env.NOOPOLIS_LOOK ||= "current";
const defaultMaxWorkers = softwareGl ? 1 : Math.max(1, Math.floor(availableParallelism() / 2) - 1);
export default mergeConfig(base, {
  test: { maxWorkers: base.test?.maxWorkers ?? defaultMaxWorkers, sequence: { sequencer: ShardByTime } },
});
