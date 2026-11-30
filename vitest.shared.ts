import { realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { defineProject, mergeConfig, type ViteUserConfig } from "vitest/config";

const repo = fileURLToPath(new URL("./", import.meta.url));

// Defaults every workspace project shares. The suite ran under node:test before, which has no
// time limit and runs after hooks in the order they were added.
const shared = defineProject({
  // Tests import modules they generate in temporary folders.
  server: { fs: { allow: [repo, realpathSync(tmpdir())] } },
  test: {
    environment: "node",
    testTimeout: 120_000,
    hookTimeout: 120_000,
    sequence: { hooks: "list" },
  },
});

export const project = (config: ViteUserConfig): ViteUserConfig => mergeConfig(shared, config);
