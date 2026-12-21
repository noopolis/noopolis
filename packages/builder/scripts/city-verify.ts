// Checks a real city against the fidelity checklist (docs/city-fidelity.md) and prints it, line by line: what passed,
// what failed and why, and what needs a person's screenshot. Exits 1 on any failure.
// Optional performance benchmarks run only when --benchmarks is passed explicitly (build first: pnpm build).
//   pnpm city:verify <id> [--benchmarks]
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { budgetTests, loadVerifiedCity, verifyCity, type Check } from "./city-verify-checks.ts";

const id = process.argv[2] ?? "";
const runBenchmarks = process.argv.includes("--benchmarks");
await loadVerifiedCity(id);
const checks: Check[] = verifyCity(id);
if (runBenchmarks) {
  const files = budgetTests(id).filter((file) => existsSync(file));
  if (files.length) {
    const repo = fileURLToPath(new URL("../../../", import.meta.url));
    const run = spawnSync("node_modules/.bin/vitest", ["run", "--no-file-parallelism", "--config", "vitest.browser.config.ts", ...files],
      { cwd: repo, stdio: "inherit", env: { ...process.env, NOOPOLIS_BENCHMARKS: "1" } });
    checks.push({ section: "Budgets", label: "optional load-budget and long-task benchmarks",
      status: run.status === 0 ? "pass" : "fail", detail: files.map((file) => file.split("/").at(-1)).join(", ") });
  }
}
const marks: Record<Check["status"], string> = { pass: "[pass] ", fail: "[FAIL] ", human: "[look] ", browser: "[run]  " };
console.log("City " + id + ": docs/city-fidelity.md");
for (const section of new Set(checks.map((check) => check.section))) {
  console.log("\n" + section);
  for (const check of checks.filter((line) => line.section === section))
    console.log("  " + marks[check.status] + check.label + (check.detail ? " (" + check.detail + ")" : ""));
}
const count = (status: Check["status"]): number => checks.filter((check) => check.status === status).length;
console.log(`\n${count("pass")} passed, ${count("fail")} failed, ${count("human")} need a screenshot.`);
if (count("fail")) process.exitCode = 1;
