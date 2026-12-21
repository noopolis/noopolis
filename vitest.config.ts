import { defineConfig } from "vitest/config";
import { benchmarksEnabled, performanceTests, project, serialTests } from "./vitest.shared.ts";

// Every functional workspace test in one run. `vitest.browser.config.ts` adds headless Chrome.
// Dedicated performance benchmarks stay excluded unless NOOPOLIS_BENCHMARKS=1 is set explicitly.
export default defineConfig({
  test: {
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
