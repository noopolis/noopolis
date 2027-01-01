import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import { planCi, splitLongFiles } from "./ci-plan.ts";
import { affectedScenarios, cityScenarios, longTestSeconds } from "./city-scenarios.ts";

const folderPackage = "packages/noopolis/scripts/folder-package.test.ts";
const plan = (paths: string[]) => planCi({
  eventName: "pull_request",
  diffReliable: true,
  changes: paths.map((file) => ({ status: "M", path: file })),
  fastTests: new Set(["scripts/workflows.test.ts"]),
  fullTests: new Set(["scripts/workflows.test.ts", folderPackage, ...cityScenarios]),
});

test("broad mode moves every long file out of the gate, once each, onto machines of about six minutes", () => {
  const berlin = plan(["packages/registry/cities/berlin/map.json"]);
  const { gate, long } = splitLongFiles(berlin);
  assert.equal(berlin.mode, "broad");
  assert.deepEqual(gate, []);
  assert.equal(long.length, 3);
  assert.deepEqual(long.flat().sort(), [...cityScenarios].sort());
  for (const files of long) {
    const seconds = files.reduce((sum, file) => sum + (longTestSeconds[file] ?? Number.NaN), 0);
    assert.ok(seconds <= 360, `${files.join(", ")} needs ${seconds} s`);
  }
});

test("a broad change without long files asks for no long job", () => {
  assert.deepEqual(splitLongFiles(plan(["packages/registry/cities/paris/map.json"])), { gate: [], long: [] });
});

test("a change to the layout a worker hands over runs the nightly test that reads its parts", () => {
  assert.deepEqual(affectedScenarios(["packages/builder/src/worlds/engines/street/layout/city-map-layout.ts"]),
    ["packages/builder/src/simulation/scenarios/session-compile.test.ts"]);
});

test("files that need a built package stay in the gate, and targeted modes keep all their files there", () => {
  assert.deepEqual(splitLongFiles(plan([folderPackage, "package.json"])), { gate: [folderPackage], long: [] });
  const targeted = plan([...cityScenarios]);
  assert.equal(targeted.mode, "targeted-extended");
  assert.deepEqual(splitLongFiles(targeted), { gate: targeted.files, long: [] });
});

test("the plan step gives the workflow an empty gate list and one entry for each machine", (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), "noopolis-ci-long-"));
  t.onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const output = path.join(dir, "output.txt");
  execFileSync(process.execPath, [fileURLToPath(new URL("ci-plan.ts", import.meta.url)), "--github-output"], {
    env: { ...process.env, GITHUB_EVENT_NAME: "merge_group", GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: "", RUNNER_TEMP: dir },
    stdio: "pipe",
  });
  const entries = Object.fromEntries(readFileSync(output, "utf8").trim().split("\n").map((line) => {
    const at = line.indexOf("=");
    return [line.slice(0, at), line.slice(at + 1)];
  })) as Record<string, string>;
  const groups = JSON.parse(entries.long_groups ?? "") as string[];
  assert.equal(entries.mode, "broad");
  assert.equal(entries.file_count, "0");
  assert.equal(entries.long_count, String(groups.length));
  assert.deepEqual(groups.flatMap((files) => files.split("\n")).sort(), [...cityScenarios].sort());
});
