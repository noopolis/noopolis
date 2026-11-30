// Usage: node scripts/verify.ts [--fast]
// The one pass/fail check. Full mode is what CI runs. --fast checks only files changed on this branch
// and in the working tree: incremental type check, ESLint on those files and the tests that import them.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../", import.meta.url));
const bin = (name: string): string => path.join(repo, "node_modules/.bin", name);
const eslint = [bin("eslint"), "--flag", "unstable_native_nodejs_ts_config", "--max-warnings", "0"];

interface Step { name: string; command: string[] }

const full: Step[] = [
  { name: "build", command: ["pnpm", "build"] },
  { name: "dependency rules", command: ["pnpm", "lint:deps"] },
  { name: "eslint", command: [...eslint, "."] },
  { name: "types", command: [bin("tsc"), "-b"] },
  // The test step includes the registry drift check and the shrink-only ratchets.
  { name: "tests", command: [bin("vitest"), "run"] },
];

const git = (...args: string[]): string[] =>
  execFileSync("git", args, { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).split("\n").filter(Boolean);

function changedFiles(): string[] {
  // Compare with where this branch left main; without a main branch, with the last commit.
  let base = "HEAD";
  for (const main of ["main", "origin/main"]) {
    try {
      base = git("merge-base", "HEAD", main)[0] ?? base;
      break;
    } catch {
      // Try the next name for main.
    }
  }
  const files = new Set([...git("diff", "--name-only", base), ...git("ls-files", "--others", "--exclude-standard")]);
  return [...files].filter((file) => existsSync(path.join(repo, file)));
}

function fastSteps(): Step[] {
  const changed = changedFiles();
  const lintable = changed.filter((file) => /\.(js|jsx|mjs|cjs|ts)$/.test(file));
  const steps: Step[] = [{ name: "types", command: [bin("tsc"), "-b"] }];
  if (lintable.length) steps.push({ name: "eslint (changed)", command: [...eslint, "--no-warn-ignored", ...lintable] });
  if (lintable.length)
    steps.push({ name: "tests (related)", command: [bin("vitest"), "related", "--run", "--passWithNoTests", ...lintable] });
  console.log(`verify:fast: ${changed.length} changed file(s), ${lintable.length} lintable`);
  return steps;
}

const steps = process.argv.includes("--fast") ? fastSteps() : full;
const started = performance.now();
for (const { name, command } of steps) {
  const [program = "", ...args] = command;
  const begin = performance.now();
  console.log(`\n== ${name}`);
  const { status } = spawnSync(program, args, { cwd: repo, stdio: "inherit" });
  const seconds = ((performance.now() - begin) / 1000).toFixed(1);
  if (status !== 0) {
    console.error(`\nFAIL ${name} (${seconds}s). Fix it and rerun.`);
    process.exit(1);
  }
  console.log(`ok ${name} (${seconds}s)`);
}
console.log(`\nPASS in ${((performance.now() - started) / 1000).toFixed(1)}s`);
