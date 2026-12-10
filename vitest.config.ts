import { defineConfig } from "vitest/config";
import { project, serialTests } from "./vitest.shared.ts";

// Every workspace test in one run. `vitest.browser.config.ts` adds headless Chrome.
export default defineConfig({
  test: {
    // node:test runs after hooks in the order they were added.
    sequence: { hooks: "list" },
    projects: [
      "packages/model",
      "packages/ui",
      "packages/builder",
      "packages/noopolis",
      project({ test: { name: "repo", include: ["scripts/**/*.test.{js,ts}"] } }),
      // The builder's serial tests run after every other file, one at a time, so no other test shares the machine.
      project({
        root: "packages/builder",
        test: { name: "builder-serial", include: serialTests, maxWorkers: 1, sequence: { groupOrder: 1 } },
      }),
    ],
  },
});
