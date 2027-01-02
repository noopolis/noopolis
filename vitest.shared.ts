import { realpathSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { defineProject, mergeConfig, type ViteUserConfig } from "vitest/config";

const repo = fileURLToPath(new URL("./", import.meta.url));
const vitestSoftwareGl = path.join(repo, "scripts/vitest-software-gl.ts");

// Software WebGL (headless SwiftShader without a GPU) renders slower than hardware GPUs.
// One factor scales both Vitest and Playwright timeouts on software-GL runs only.
export const SOFTWARE_GL_TIMEOUT_FACTOR = 3;
export const softwareGlTimeoutFactor = process.env.NOOPOLIS_SWIFTSHADER && !process.env.NOOPOLIS_GPU
  ? SOFTWARE_GL_TIMEOUT_FACTOR
  : 1;
if (softwareGlTimeoutFactor > 1) process.env.NOOPOLIS_TIMEOUT_FACTOR = String(softwareGlTimeoutFactor);

const softwareGlTimeoutPlugin = softwareGlTimeoutFactor > 1 ? [{
  name: "noopolis-software-gl-timeouts",
  enforce: "pre" as const,
  resolveId(id: string, importer?: string) {
    if (id === "vitest" && importer && path.resolve(importer) !== vitestSoftwareGl) return vitestSoftwareGl;
    return null;
  },
}] : [];

// Defaults every workspace project shares. The suite ran under node:test before, which has no
// time limit and runs after hooks in the order they were added.
const model = path.dirname(createRequire(import.meta.url).resolve("@noopolis/model/package.json"));

const shared = defineProject({
  plugins: softwareGlTimeoutPlugin,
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
    testTimeout: 120_000 * softwareGlTimeoutFactor,
    hookTimeout: 120_000 * softwareGlTimeoutFactor,
    sequence: { hooks: "list" },
  },
});

// Opt-in flag for dedicated performance benchmarks. Routine tests and CI keep this off;
// only enable it when the user explicitly requests performance benchmarking.
export const benchmarksEnabled = process.env.NOOPOLIS_BENCHMARKS === "1";

// Dedicated performance tests (load budgets, long-task stalls, GPU frame rates, timing microbenchmarks).
// Excluded from routine test selection and CI defaults; included only when NOOPOLIS_BENCHMARKS=1 is set.
export const performanceTests = [
  "scripts/*-long-tasks-browser.test.ts",
  "scripts/*-load-budget-browser.test.ts",
  "scripts/{body-looks-rush,crowd-flow-timing,rush-frames}-browser.test.ts",
];

// Heavy functional builder tests (whole-city compiles, real-time timeline/replay, or GPU-heavy visual checks)
// that run one file at a time after the parallel suite (`builder-serial`) so parallel load does not starve them.
export const serialTests = [
  "scripts/city-drift-scan.test.ts",
  "scripts/{app-shell,moonlight}-browser.test.ts",
  "src/simulation/scenarios/steered-walk-browser.test.ts",
  "src/simulation/scenarios/{amsterdam-walking-day,city-steered,city-traffic,live-groups,live-population,live-wasm,opening-hours}.test.ts",
  "src/workbench/timeline/{time-jump,timeline-replay,timeline-traffic}-browser.test.ts",
  "src/worlds/engines/street/layout/{city-map-settled,city-map-traffic,city-map-visit,stadium-bowl,street-traffic-placement}.test.ts",
  "src/worlds/engines/street/layout/{city-transit-lower,paris-landmark-arc-de-triomphe,paris-landmark-eiffel}.test.ts",
  "src/worlds/engines/street/view/{amsterdam-pedestrians,street-squares-day,street-walkers}.test.ts",
  "src/worlds/shared/three/dot-draws-browser.test.ts",
];

export const project = (config: ViteUserConfig): ViteUserConfig => mergeConfig(shared, config);
