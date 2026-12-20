import { realpathSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { defineProject, mergeConfig, type ViteUserConfig } from "vitest/config";

const repo = fileURLToPath(new URL("./", import.meta.url));

// Defaults every workspace project shares. The suite ran under node:test before, which has no
// time limit and runs after hooks in the order they were added.
const model = path.dirname(createRequire(import.meta.url).resolve("@noopolis/model/package.json"));

const shared = defineProject({
  // Tests run the model's TypeScript source, so they never exercise a stale dist/.
  resolve: {
    alias: [
      { find: /^@noopolis\/model$/, replacement: path.join(model, "src/index.ts") },
      { find: /^@noopolis\/model\/folder$/, replacement: path.join(model, "src/folder/index.ts") },
    ],
  },
  // Tests import modules they generate in temporary folders.
  server: { fs: { allow: [repo, realpathSync(tmpdir())] } },
  test: {
    // Every project, run from the root or its own folder, first brings the generated files up to date.
    globalSetup: [path.join(repo, "scripts/generated-setup.ts")],
    environment: "node",
    testTimeout: 120_000,
    hookTimeout: 120_000,
    sequence: { hooks: "list" },
  },
});

// Builder tests that time this machine (long tasks, load, paint and frame budgets, milliseconds per tick or per call)
// or are too heavy to share it (whole-city compiles near their time limit, or a city played in real time while
// other Chromes draw cities on the same GPU). Alongside a full parallel run they measure the load, not the code, so
// they run as their own project after it, one file at a time (`builder-serial`).
export const serialTests = [
  "scripts/city-drift-scan.test.ts",
  "scripts/*-long-tasks-browser.test.ts",
  "scripts/*-load-budget-browser.test.ts",
  "scripts/{app-shell,body-looks-rush,crowd-flow-timing,moonlight,rush-frames}-browser.test.ts",
  "src/simulation/scenarios/{amsterdam-walking-day,city-traffic,live-groups,live-population,live-wasm}.test.ts",
  "src/workbench/timeline/{time-jump,timeline-replay,timeline-traffic}-browser.test.ts",
  "src/worlds/engines/street/layout/{city-map-traffic,city-map-visit,stadium-bowl,street-traffic-placement}.test.ts",
  "src/worlds/engines/street/layout/{city-transit-lower,paris-landmark-arc-de-triomphe,paris-landmark-eiffel}.test.ts",
  "src/worlds/engines/street/view/{amsterdam-pedestrians,street-walkers}.test.ts",
  "src/worlds/shared/three/dot-draws-browser.test.ts",
];

export const project = (config: ViteUserConfig): ViteUserConfig => mergeConfig(shared, config);
