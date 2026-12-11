// Checks a real city against the fidelity checklist (docs/city-fidelity.md) and prints it, line by line: what passed,
// what failed and why, what needs a person's screenshot and which browser tests hold its budgets. With --browser it
// runs those tests too (build the static site first: pnpm build). Exits 1 on any failure.
//   pnpm city:verify <id> [--browser]
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { budgetTests, loadVerifiedCity, verifyCity, type Check } from "./city-verify-checks.ts";

const id = process.argv[2] ?? "";
const browser = process.argv.includes("--browser");
await loadVerifiedCity(id);
const checks: Check[] = verifyCity(id);
if (browser) {
  const repo = fileURLToPath(new URL("../../../", import.meta.url));
  const run = spawnSync("node_modules/.bin/vitest", ["run", "--no-file-parallelism", "--config", "vitest.browser.config.ts", ...budgetTests(id)], { cwd: repo, stdio: "inherit" });
  for (const check of checks) if (check.status === "browser") check.status = run.status === 0 ? "pass" : "fail";
}
const marks: Record<Check["status"], string> = { pass: "[pass] ", fail: "[FAIL] ", human: "[look] ", browser: "[run]  " };
console.log("City " + id + ": docs/city-fidelity.md");
for (const section of new Set(checks.map((check) => check.section))) {
  console.log("\n" + section);
  for (const check of checks.filter((line) => line.section === section))
    console.log("  " + marks[check.status] + check.label + (check.detail ? " (" + check.detail + ")" : ""));
}
const count = (status: Check["status"]): number => checks.filter((check) => check.status === status).length;
console.log(`\n${count("pass")} passed, ${count("fail")} failed, ${count("human")} need a screenshot, ${count("browser")} need --browser.`);
if (count("fail")) process.exitCode = 1;
