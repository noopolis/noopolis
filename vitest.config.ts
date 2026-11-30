import { defineConfig } from "vitest/config";
import { project } from "./vitest.shared.ts";

// Every workspace test in one run. `vitest.browser.config.ts` adds headless Chrome.
export default defineConfig({
  test: {
    // node:test runs after hooks in the order they were added.
    sequence: { hooks: "list" },
    projects: [
      "packages/model",
      "packages/builder",
      "packages/noopolis",
      project({ test: { name: "repo", include: ["scripts/**/*.test.{js,ts}"] } }),
    ],
  },
});
