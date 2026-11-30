import base from "./vitest.config.ts";

// The browser tests launch headless Chrome through this Playwright package; without it they skip.
process.env.NOOPOLIS_PLAYWRIGHT ||= "playwright-core";

export default base;
