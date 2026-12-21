// pnpm test:focus [--list] [--deferred] [--base <ref> | paths...]
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { bin, changedFiles, repo } from "./changed-files.ts";
import { testPlan } from "./test-plan.ts";

const { values, positionals } = parseArgs({
  options: { deferred: { type: "boolean" }, list: { type: "boolean" }, base: { type: "string" } },
  allowPositionals: true,
});
if (values.base && positionals.length) throw Error("Choose a base or explicit files.");
const changes = positionals.length ? positionals.map((name) => {
  const file = path.relative(repo, path.resolve(name));
  if (file.startsWith("../") || !existsSync(name) || !statSync(name).isFile()) throw Error("Expected a repository file: " + name);
  return file;
}) : changedFiles(values.base);

// Use Vitest's own discovery, including workspace exclusions and the serial project.
// Listing files does not import the tests, build cities or launch Chrome.
const quick = "vitest.fast.config.ts";
function files(config: string): string[] {
  const json = execFileSync(bin("vitest"), ["list", "--filesOnly", "--json", "--config", config], { cwd: repo, encoding: "utf8" });
  const entries: { file: string }[] = JSON.parse(json);
  return entries.map(({ file }) => path.relative(repo, file));
}

if (!changes.length) {
  console.log("No changes. Pass a file or --base HEAD^ to check the last commit.");
} else {
  const fast = new Set(files(quick));
  const tests = files("vitest.config.ts").map(file => ({
    file, fast: fast.has(file), source: readFileSync(path.join(repo, file), "utf8"),
  }));
  const plan = testPlan(changes, tests);
  const run = values.deferred ? plan.deferred : plan.selected;
  const config = values.deferred ? "vitest.browser.config.ts" : quick;
  console.log(`Changed paths: ${changes.length}. Fast files: ${plan.selected.length}. Files with deeper checks: ${plan.deferred.length}.`);
  if (!values.deferred && plan.fallback.size) {
    console.log("Smoke checks only for " + plan.fallback.size + " paths. Use --list for details.");
    if (values.list) for (const [file, check] of plan.fallback) console.log(file + " -> " + check);
  }
  for (const file of plan.uncovered) console.warn("No fast check: " + file);
  if (!values.deferred && plan.deferred.length) {
    console.log("Run the same selection with --deferred after building for the deeper checks.");
    if (values.list) for (const file of plan.deferred) console.log("Deferred: " + file);
  }
  if (values.list) for (const file of run) console.log(file);
  else if (run.length) {
    const result = spawnSync(bin("vitest"), ["run", "--config", config, "--maxWorkers=2", ...run],
      { cwd: repo, stdio: "inherit" });
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
  } else console.log("No matching tests selected.");
  if (!values.deferred && plan.uncovered.length) process.exitCode = 1;
}
