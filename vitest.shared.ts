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
    environment: "node",
    testTimeout: 120_000,
    hookTimeout: 120_000,
    sequence: { hooks: "list" },
  },
});

export const project = (config: ViteUserConfig): ViteUserConfig => mergeConfig(shared, config);
