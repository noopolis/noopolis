import { defineConfig } from "vitest/config";
import { benchmarksEnabled, performanceTests, project, serialTests } from "./vitest.shared.ts";

// Vitest applies VITEST_MAX_WORKERS inside resolveConfig for every project, overriding
// project-level maxWorkers: 1 on serial suites. Hoist it to the root config instead so
// parallel projects honor the cap while serial projects keep maxWorkers: 1.
const rawMaxWorkers = process.env.VITEST_MAX_WORKERS;
const parsedMaxWorkers = rawMaxWorkers ? Number.parseInt(rawMaxWorkers, 10) : Number.NaN;
const envMaxWorkers = Number.isInteger(parsedMaxWorkers) && parsedMaxWorkers > 0 ? parsedMaxWorkers : undefined;
if (rawMaxWorkers !== undefined) delete process.env.VITEST_MAX_WORKERS;

// Every functional workspace test in one run. `vitest.browser.config.ts` adds headless Chrome.
// Dedicated performance benchmarks stay excluded unless NOOPOLIS_BENCHMARKS=1 is set explicitly.
export default defineConfig({
  test: {
    ...(envMaxWorkers !== undefined ? { maxWorkers: envMaxWorkers } : {}),
    // node:test runs after hooks in the order they were added.
    sequence: { hooks: "list" },
    projects: [
      "packages/model",
      "packages/ui",
      "packages/builder",
      "packages/noopolis",
      project({ test: { name: "website", include: ["website/{src,scripts}/**/*.test.{js,ts}"] } }),
      project({ test: { name: "repo", include: ["scripts/**/*.test.{js,ts}"] } }),
      // The builder's serial functional tests run after every other file, one at a time.
      project({
        root: "packages/builder",
        test: { name: "builder-serial", include: serialTests, maxWorkers: 1, sequence: { groupOrder: 1 } },
      }),
      ...(benchmarksEnabled ? [
        project({
          root: "packages/builder",
          test: { name: "builder-benchmarks", include: performanceTests, maxWorkers: 1, sequence: { groupOrder: 2 } },
        }),
      ] : []),
    ],
  },
});
