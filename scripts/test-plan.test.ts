import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "vitest";
import { bin, changedFiles, repo } from "./changed-files.ts";
import { regressions, smoke, testPlan, type TestFile } from "./test-plan.ts";

test("a task compares with the integration branch, including renames and untracked files", t => {
  const cwd = mkdtempSync(path.join(tmpdir(), "noopolis-changes-"));
  t.onTestFinished(() => rmSync(cwd, { force: true, recursive: true }));
  const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.invalid",
    "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...args], { cwd });
  git("init", "--quiet", "-b", "fixture");
  git("commit", "--quiet", "--allow-empty", "-m", "test: start");
  git("branch", "main");
  git("switch", "--quiet", "-c", "ui/finetune");
  writeFileSync(path.join(cwd, "baseline.ts"), "");
  git("add", ".");
  git("commit", "--quiet", "-m", "test: integration");
  git("switch", "--quiet", "-c", "task");
  assert.deepEqual(changedFiles(undefined, cwd), []);
  assert.deepEqual(changedFiles("main", cwd), ["baseline.ts"]);
  git("mv", "baseline.ts", "renamed.tsx");
  git("commit", "--quiet", "-m", "test: rename");
  writeFileSync(path.join(cwd, "pending test.ts"), "");
  assert.deepEqual(changedFiles(undefined, cwd), ["baseline.ts", "pending test.ts", "renamed.tsx"]);
  assert.throws(() => changedFiles("unknown-branch", cwd));
});

test("TSX siblings and direct imports run once, browser and whole-city checks stay visible", () => {
  const files: TestFile[] = [
    { file: "ui/panel.test.ts", source: "", fast: true },
    { file: "ui/panel-browser.test.ts", source: "", fast: false },
    { file: "checks/click.test.ts", source: 'import { show } from "../ui/panel.tsx"', fast: true },
    { file: "packages/mixed.test.ts", source: 'import "../ui/panel.tsx"; const driver = process.env.NOOPOLIS_PLAYWRIGHT', fast: true },
    { file: "ui/city.test.ts", source: 'import "./panel.tsx"', fast: false },
    { file: "ui/other.test.ts", source: "", fast: true },
  ];
  const plan = testPlan(["ui/panel.tsx", "ui/panel.test.ts", "unknown.ts"], files);
  assert.deepEqual(plan.selected, ["checks/click.test.ts", "packages/mixed.test.ts", "ui/panel.test.ts"]);
  assert.deepEqual(plan.deferred, ["packages/mixed.test.ts", "ui/city.test.ts", "ui/panel-browser.test.ts"]);
  assert.deepEqual(plan.uncovered, ["unknown.ts"]);
});

test("every smoke check is in the fast tier and the full run includes every quick and browser file", () => {
  const files = (config: string) => {
    const data: { file: string }[] = JSON.parse(execFileSync(bin("vitest"),
      ["list", "--filesOnly", "--config", config, "--json"], { cwd: repo, encoding: "utf8" }));
    return data.map(({ file }) => path.relative(repo, file));
  };
  const full = files("vitest.browser.config.ts"), quick = new Set(files("vitest.fast.config.ts"));
  const all = new Set(full);
  assert.equal(full.length, all.size);
  assert.deepEqual(all, new Set(files("vitest.config.ts")));
  for (const file of quick) assert.ok(all.has(file) && !file.includes("-browser.test."), file);
  for (const [, file] of [...smoke, ...regressions]) assert.ok(quick.has(file), file);
  assert.ok(all.has("packages/builder/scripts/render-snapshots-browser.test.ts"));
  const tests = full.map(file => ({ file, fast: quick.has(file), source: "" }));
  const slow = "packages/builder/src/simulation/scenarios/live-wasm.test.ts";
  const plan = testPlan([slow, "packages/builder/styles/agent-editor.css"], tests);
  assert.deepEqual(plan.selected, ["packages/builder/src/simulation/scenarios/live-wasm-smoke.test.ts", "packages/builder/styles/stylesheets.test.ts"]);
  assert.deepEqual(plan.deferred, [slow]);
});

test("indirect regressions run alongside a direct fast match for each isolated edit", () => {
  const worlds = "packages/builder/src/worlds/", street = worlds + "engines/street/";
  const trips = street + "layout/indoor-navigation.test.ts";
  const cases = [
    [street + "layout/berlin-landmark-fernsehturm", street + "three/city-backdrop-landmarks.test.ts"],
    [worlds + "shared/layout/plan-furnish-home", street + "layout/city-floors.test.ts"],
    [worlds + "shared/layout/kit-furnish", street + "layout/city-floors.test.ts"],
    ["packages/builder/src/simulation/catalog/world-starts", trips],
    [worlds + "shared/layout/city-layout", trips],
    [street + "layout/street-paths", trips],
  ] as const;
  for (const [source, regression] of cases) {
    const files = [source + ".test.ts", regression].map(file => ({ file, source: "", fast: true }));
    const plan = testPlan([source + ".ts"], files);
    assert.deepEqual(plan.selected, files.map(t => t.file).sort(), source);
  }
});

test("the design schema and its skill copy each select the drift check", () => {
  const file = "scripts/design-schema.test.ts";
  for (const dir of ["schemas", "skills/noopolis-simulation/references"]) {
    const plan = testPlan([dir + "/noopolis.design.v1.schema.json"], [{ file, fast: true, source: "" }]);
    assert.deepEqual(plan.selected, [file]);
    assert.deepEqual(plan.uncovered, []);
  }
});
