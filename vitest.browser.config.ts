import { availableParallelism } from "node:os";
import { mergeConfig } from "vitest/config";
import base from "./vitest.config.ts";

// The browser tests launch headless Chrome through this Playwright package; without it they skip.
process.env.NOOPOLIS_PLAYWRIGHT ||= "playwright-core";

// Every browser test file runs its own Chrome (browser, GPU and renderer processes). One file per core
// starved them on an 18-core Mac: page loads passed five seconds under 4x CPU throttling. Half the cores
// keeps the suite as fast (62 s plain, 83 s throttled, against 55 to 62 s and 103 s) without the timeouts.
export default mergeConfig(base, { test: { maxWorkers: Math.max(2, Math.floor(availableParallelism() / 2)) } });
