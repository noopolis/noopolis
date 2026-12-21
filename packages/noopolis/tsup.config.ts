import { execFileSync } from "node:child_process";
import { defineConfig } from "tsup";

// The commit the CLI is built from, "+dirty" when its tool sources had changes. `noopolis --version` prints it, so the
// installed skill can tell a build of its pinned checkout from any other.
function buildIdentity(): string {
  try {
    const git = (...args: string[]): string => execFileSync("git", args, { encoding: "utf8" }).trim();
    // tsup writes its config, bundled, beside it while it builds: that file is not a source change.
    const dirty = git("status", "--porcelain", "--", "..", "../../scripts", "../../skills", "../../schemas", ":(exclude,glob)**/tsup.config.bundled_*");
    return git("rev-parse", "HEAD") + (dirty ? "+dirty" : "");
  } catch {
    return "unknown";
  }
}

// The published CLI. The builder modules it runs are bundled, because parts of the builder source are
// TypeScript and Node does not strip types inside node_modules. Other dependencies, the registry and
// the builder's static build install beside it.
export default defineConfig({
  entry: { noopolis: "bin/noopolis.ts" },
  format: ["esm"],
  platform: "node",
  target: "node22",
  outDir: "dist",
  clean: true,
  noExternal: [/^@noopolis\/builder(\/|$)/],
  define: { __NOOPOLIS_BUILD__: JSON.stringify(buildIdentity()) },
});
