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

test("every smoke check is in the fast tier, functional browser tests stay included, and benchmarks stay opt-in", () => {
  const files = (config: string, extraEnv?: Record<string, string>) => {
    const env = { ...process.env };
    delete env.NOOPOLIS_BENCHMARKS;
    delete env.NOOPOLIS_GPU;
    const data: { file: string }[] = JSON.parse(execFileSync(bin("vitest"),
      ["list", "--filesOnly", "--config", config, "--json"], { cwd: repo, encoding: "utf8", env: { ...env, ...extraEnv } }));
    return data.map(({ file }) => path.relative(repo, file));
  };
  const isDedicatedBenchmark = (file: string) =>
    /-(?:load-budget|long-tasks)-browser\.test\.ts$/.test(file) ||
    /^packages\/builder\/scripts\/(?:body-looks-rush|crowd-flow-timing|rush-frames)-browser\.test\.ts$/.test(file);

  const full = files("vitest.browser.config.ts"), quick = new Set(files("vitest.fast.config.ts"));
  const all = new Set(full);
  assert.equal(full.length, all.size);
  assert.deepEqual(all, new Set(files("vitest.config.ts")));
  for (const file of quick) assert.ok(all.has(file) && !file.includes("-browser.test."), file);
  for (const [, file] of [...smoke, ...regressions]) assert.ok(quick.has(file), file);

  // Website unit tests are discovered in both fast and full suites.
  assert.ok(all.has("website/src/scripts/landing-slideshow.test.ts"), "missing website unit test in full config");
  assert.ok(quick.has("website/src/scripts/landing-slideshow.test.ts"), "missing website unit test in fast config");

  // Routine test configs never select dedicated performance benchmarks by default.
  for (const file of [...all, ...quick]) assert.equal(isDedicatedBenchmark(file), false, "unexpected benchmark in default config: " + file);

  // Functional browser and serial coverage stays intact by default.
  for (const functional of [
    "packages/builder/scripts/render-snapshots-browser.test.ts",
    "packages/builder/scripts/app-shell-browser.test.ts",
    "packages/builder/scripts/moonlight-browser.test.ts",
    "packages/builder/scripts/chrome-driver.test.ts",
    "packages/builder/scripts/city-drift-scan.test.ts",
    "packages/builder/src/workbench/timeline/time-jump-browser.test.ts",
    "packages/builder/src/workbench/timeline/timeline-replay-browser.test.ts",
    "packages/builder/src/workbench/timeline/timeline-traffic-browser.test.ts",
    "packages/builder/src/worlds/shared/three/dot-draws-browser.test.ts",
  ]) {
    assert.ok(all.has(functional), "missing functional test in default config: " + functional);
  }

  // Explicit opt-in discovers dedicated performance benchmarks without running them.
  const optIn = new Set(files("vitest.browser.config.ts", { NOOPOLIS_BENCHMARKS: "1" }));
  for (const bench of [
    "packages/builder/scripts/amsterdam-load-budget-browser.test.ts",
    "packages/builder/scripts/amsterdam-long-tasks-browser.test.ts",
    "packages/builder/scripts/body-looks-rush-browser.test.ts",
    "packages/builder/scripts/crowd-flow-timing-browser.test.ts",
    "packages/builder/scripts/rush-frames-browser.test.ts",
  ]) {
    assert.equal(all.has(bench), false, "benchmark leaked into default config: " + bench);
    assert.ok(optIn.has(bench), "benchmark missing from explicit NOOPOLIS_BENCHMARKS=1 config: " + bench);
  }

  // Routine focus selection never selects or defers dedicated performance benchmarks.
  const tests = full.map(file => ({ file, fast: quick.has(file), source: "" }));
  const slow = "packages/builder/src/simulation/scenarios/live-wasm.test.ts";
  const plan = testPlan([slow, "packages/builder/styles/agent-editor.css", "packages/builder/scripts/workload-driver.ts"], tests);
  assert.deepEqual(plan.selected, [
    "packages/builder/src/app/shell-skeleton.test.ts",
    "packages/builder/src/simulation/scenarios/live-wasm-smoke.test.ts",
    "packages/builder/styles/stylesheets.test.ts",
  ]);
  assert.deepEqual(plan.deferred, [slow]);
  for (const file of [...plan.selected, ...plan.deferred]) {
    assert.equal(isDedicatedBenchmark(file), false, "benchmark leaked into testPlan: " + file);
  }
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
