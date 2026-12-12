// Local verification, the fast branch check and nightly verification share one runner.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { bin, changedFiles, repo } from "./changed-files.ts";

const { values } = parseArgs({ options: {
  fast: { type: "boolean" }, browser: { type: "boolean" }, base: { type: "string" },
} });
if (values.browser && values.fast) throw Error("Choose --fast or --browser.");
if (values.base && !values.fast) throw Error("--base requires --fast.");
const eslint = [bin("eslint"), "--flag", "unstable_native_nodejs_ts_config", "--max-warnings", "0"];

interface Step { name: string; command: string[] }

const full: Step[] = [
  { name: "build", command: ["pnpm", "build"] },
  { name: "dependency rules", command: ["pnpm", "lint:deps"] },
  { name: "eslint", command: [...eslint, "."] },
  { name: "types", command: ["pnpm", "typecheck"] },
  // The test step includes the registry drift check.
  { name: "tests", command: values.browser ? ["pnpm", "test:browser"] : [bin("vitest"), "run"] },
];

function fastSteps(): Step[] {
  const changed = changedFiles(values.base);
  const lintable = changed.filter(file => /\.[cm]?[jt]sx?$/.test(file) && existsSync(path.join(repo, file)));
  const steps: Step[] = [{ name: "types", command: ["pnpm", "typecheck"] }];
  if (lintable.length) steps.push({ name: "eslint (changed)", command: [...eslint, "--no-warn-ignored", "--", ...lintable] });
  const related = changed.filter(file => /\.(?:[cm]?[jt]sx?|json|css)$/.test(file));
  const fast = ["--config", "vitest.fast.config.ts", "--maxWorkers=2"];
  // Configuration, generated data and deletions can change behavior without a surviving import.
  const broad = changed.some(file => !existsSync(path.join(repo, file)) ||
    /(^|\/)(?:package\.json|pnpm-lock\.yaml|vitest[.].*|vite[.]config[.].*)$|^packages\/registry\//.test(file));
  if (changed.some(file => file.startsWith("packages/builder/styles/"))) related.push("packages/builder/styles/stylesheets.test.ts");
  if (changed.some(file => file.startsWith("packages/ui/") && file.endsWith(".css"))) related.push("packages/ui/src/tokens/colors.test.ts");
  if (changed.includes(".dependency-cruiser.cjs")) related.push("scripts/dependency-rules.test.ts");
  if (broad) steps.push({ name: "fast tests", command: [bin("vitest"), "run", ...fast] });
  else if (related.length) steps.push({ name: "related fast tests", command: [
    bin("vitest"), "related", "--run", ...fast, "--passWithNoTests", ...related,
  ] });
  console.log(`verify:fast: ${changed.length} changed file(s), ${lintable.length} lintable`);
  return steps;
}

const steps = values.fast ? fastSteps() : full;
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
