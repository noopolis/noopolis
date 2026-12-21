import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import { isDocsOnlyPr, parseNameStatusZ, planCi, runTargetedVitest, verifyVitestJsonReport } from "./ci-plan.ts";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const vitestBin = path.join(repoRoot, "node_modules/.bin/vitest");

function listVitestFiles(config: string): Set<string> {
  const env = { ...process.env };
  delete env.NOOPOLIS_BENCHMARKS;
  delete env.NOOPOLIS_GPU;
  const parsed = JSON.parse(
    execFileSync(vitestBin, ["list", "--filesOnly", "--json", "--config", config], {
      cwd: repoRoot,
      encoding: "utf8",
      env,
    }),
  ) as { file: string }[];
  return new Set(parsed.map(({ file }) => path.relative(repoRoot, file).split(path.sep).join("/")));
}

test("parseNameStatusZ preserves renames, deletes, and spaces in filenames", () => {
  const raw = "M\0README.md\0R100\0old name.test.ts\0new name.test.ts\0D\0deleted.test.ts\0";
  assert.deepEqual(parseNameStatusZ(raw), [
    { status: "M", path: "README.md" },
    { status: "R100", oldPath: "old name.test.ts", path: "new name.test.ts" },
    { status: "D", path: "deleted.test.ts" },
  ]);
});

test("planCi routes normal fast test-only PRs to targeted-fast and extended/golden PRs to targeted-extended", () => {
  const fastTests = new Set([
    "scripts/workflows.test.ts",
    "packages/builder/scripts/landing-media-verify.test.ts",
  ]);
  const fullTests = new Set([
    ...fastTests,
    "packages/builder/src/worlds/engines/street/three/amsterdam-golden-layout.test.ts",
    "packages/builder/src/worlds/engines/street/three/amsterdam-golden-session.test.ts",
    "packages/builder/src/app/v33-phone-chrome-events-browser.test.ts",
  ]);

  const fastOnly = planCi({
    eventName: "pull_request",
    diffReliable: true,
    changes: [{ status: "M", path: "scripts/workflows.test.ts" }],
    fastTests,
    fullTests,
  });
  assert.equal(fastOnly.mode, "targeted-fast");
  assert.equal(fastOnly.config, "vitest.fast.config.ts");
  assert.deepEqual(fastOnly.files, ["scripts/workflows.test.ts"]);
  assert.equal(fastOnly.needsFfmpeg, false);

  const ffmpegFast = planCi({
    eventName: "pull_request",
    diffReliable: true,
    changes: [{ status: "M", path: "packages/builder/scripts/landing-media-verify.test.ts" }],
    fastTests,
    fullTests,
  });
  assert.equal(ffmpegFast.mode, "targeted-fast");
  assert.equal(ffmpegFast.needsFfmpeg, true);

  // Real PR #90 pattern: two Amsterdam golden files in nightlyOnly (fullTests, not fastTests).
  const goldenOnly = planCi({
    eventName: "pull_request",
    diffReliable: true,
    changes: [
      { status: "M", path: "packages/builder/src/worlds/engines/street/three/amsterdam-golden-layout.test.ts" },
      { status: "M", path: "packages/builder/src/worlds/engines/street/three/amsterdam-golden-session.test.ts" },
    ],
    fastTests,
    fullTests,
  });
  assert.equal(goldenOnly.mode, "targeted-extended");
  assert.equal(goldenOnly.config, "vitest.config.ts");
  assert.deepEqual(goldenOnly.files, [
    "packages/builder/src/worlds/engines/street/three/amsterdam-golden-layout.test.ts",
    "packages/builder/src/worlds/engines/street/three/amsterdam-golden-session.test.ts",
  ]);
});

test("planCi stays conservative for deletes, renames, mixed, browser, workflow, lock, empty, and manual runs", () => {
  const fastTests = new Set(["scripts/workflows.test.ts", "packages/builder/src/mixed.test.ts"]);
  const fullTests = new Set([
    ...fastTests,
    "packages/builder/src/app/v33-phone-chrome-events-browser.test.ts",
  ]);

  const cases: { name: string; input: Parameters<typeof planCi>[0] }[] = [
    { name: "manual workflow_dispatch", input: { eventName: "workflow_dispatch", diffReliable: true, changes: [{ status: "M", path: "README.md" }], fastTests, fullTests } },
    { name: "unreliable diff", input: { eventName: "pull_request", diffReliable: false, changes: [{ status: "M", path: "README.md" }], fastTests, fullTests } },
    { name: "empty diff", input: { eventName: "pull_request", diffReliable: true, changes: [], fastTests, fullTests } },
    { name: "deleted test", input: { eventName: "pull_request", diffReliable: true, changes: [{ status: "D", path: "scripts/workflows.test.ts" }], fastTests, fullTests } },
    { name: "renamed test", input: { eventName: "pull_request", diffReliable: true, changes: [{ status: "R100", oldPath: "a.test.ts", path: "scripts/workflows.test.ts" }], fastTests, fullTests } },
    { name: "browser test", input: { eventName: "pull_request", diffReliable: true, changes: [{ status: "M", path: "packages/builder/src/app/v33-phone-chrome-events-browser.test.ts" }], fastTests, fullTests } },
    {
      name: "mixed browser test",
      input: {
        eventName: "pull_request",
        diffReliable: true,
        changes: [{ status: "M", path: "packages/builder/src/mixed.test.ts" }],
        fastTests,
        fullTests,
        readSource: () => "const d = process.env.NOOPOLIS_PLAYWRIGHT;",
      },
    },
    { name: "workflow file", input: { eventName: "pull_request", diffReliable: true, changes: [{ status: "M", path: ".github/workflows/ci.yml" }], fastTests, fullTests } },
    { name: "lockfile", input: { eventName: "pull_request", diffReliable: true, changes: [{ status: "M", path: "pnpm-lock.yaml" }], fastTests, fullTests } },
    { name: "real source code", input: { eventName: "pull_request", diffReliable: true, changes: [{ status: "M", path: "packages/builder/src/app/main.ts" }], fastTests, fullTests } },
    { name: "docs + test mixed", input: { eventName: "pull_request", diffReliable: true, changes: [{ status: "M", path: "README.md" }, { status: "M", path: "scripts/workflows.test.ts" }], fastTests, fullTests } },
    { name: "schema doc", input: { eventName: "pull_request", diffReliable: true, changes: [{ status: "M", path: "schemas/noopolis.design.v1.schema.json" }], fastTests, fullTests } },
  ];

  for (const { name, input } of cases) {
    const res = planCi(input);
    assert.equal(res.mode, "broad", `expected broad for ${name}, got ${res.mode} (${res.reason})`);
  }
});

test("docs-only fast path accepts only passive .md prose and rejects executable .mdx", () => {
  assert.equal(isDocsOnlyPr("pull_request", true, [
    { status: "M", path: "README.md" },
    { status: "M", path: "CONTRIBUTING.md" },
    { status: "M", path: "website/src/content/docs/docs/getting-started.md" },
  ]), true);
  assert.equal(isDocsOnlyPr("pull_request", true, [{ status: "M", path: "website/src/content/docs/docs/guide.mdx" }]), false);
  assert.equal(isDocsOnlyPr("pull_request", true, [{ status: "D", path: "README.md" }]), false);
  assert.equal(isDocsOnlyPr("pull_request", true, [{ status: "M", path: "website/astro.config.mjs" }]), false);
  assert.equal(isDocsOnlyPr("workflow_dispatch", true, [{ status: "M", path: "README.md" }]), false);
});

test("broad PRs that also touch nightly/extended tests preserve explicit coverage for those files", () => {
  const fastTests = new Set(["scripts/workflows.test.ts"]);
  const goldenA = "packages/builder/src/worlds/engines/street/three/amsterdam-golden-layout.test.ts";
  const goldenB = "packages/builder/src/worlds/engines/street/three/amsterdam-golden-session.test.ts";
  const fullTests = new Set([...fastTests, goldenA, goldenB]);

  const combined = planCi({
    eventName: "pull_request",
    diffReliable: true,
    changes: [
      { status: "M", path: "packages/builder/src/worlds/shared/layout/building-floor.ts" },
      { status: "M", path: goldenA },
      { status: "M", path: goldenB },
    ],
    fastTests,
    fullTests,
  });
  assert.equal(combined.mode, "broad");
  assert.equal(combined.config, "vitest.config.ts");
  assert.deepEqual(combined.files, [goldenA, goldenB]);
  assert.equal(combined.needsFfmpeg, false, "broad gate should not install FFmpeg for non-media extended files");

  // Mixed diff where an ordinary production file sorts earlier than browser/opt-in tests still preserves coverage notes.
  const browserTest = "packages/builder/src/app/v33-phone-chrome-events-browser.test.ts";
  const optInTest = "packages/builder/src/workbench/inspector/city-jump.test.ts";
  const mixedProdAndSpecial = planCi({
    eventName: "pull_request",
    diffReliable: true,
    changes: [
      { status: "M", path: "packages/builder/src/a-prod-file.ts" },
      { status: "M", path: browserTest },
      { status: "M", path: optInTest },
    ],
    fastTests: new Set([...fastTests, optInTest]),
    fullTests: new Set([...fullTests, browserTest, optInTest]),
    readSource: (rel) => (rel === optInTest ? 'const city = process.env["NOOPOLIS_JUMP_CITY"];' : ""),
  });
  assert.equal(mixedProdAndSpecial.mode, "broad");
  assert.match(mixedProdAndSpecial.note, /Browser tests \(.*v33-phone-chrome-events-browser\.test\.ts\)/);
  assert.match(mixedProdAndSpecial.note, /Opt-in tests \(.*city-jump\.test\.ts\)/);
});

test("planner fixtures mentioning browser and opt-in flags are ordinary Node tests", () => {
  const files = ["scripts/ci-plan.test.ts", "scripts/test-plan.test.ts", "scripts/workflows.test.ts"];
  const tests = new Set(files);
  const result = planCi({
    eventName: "pull_request",
    diffReliable: true,
    changes: files.map((file) => ({ status: "M", path: file })),
    fastTests: tests,
    fullTests: tests,
    readSource: (file) => readFileSync(path.join(repoRoot, file), "utf8"),
  });
  assert.equal(result.mode, "targeted-fast");
  assert.deepEqual(result.files, files);
  assert.equal(result.note, "");
});

test("preplan needs only Node and Git, with no dependency install or checkout history", (t) => {
  const cwd = mkdtempSync(path.join(tmpdir(), "noopolis-preplan-"));
  t.onTestFinished(() => rmSync(cwd, { recursive: true, force: true }));
  const env = { PATH: process.env.PATH, GITHUB_EVENT_NAME: "pull_request" };
  const git = (...args: string[]) => execFileSync("git", args, { cwd, env, encoding: "utf8" }).trim();
  mkdirSync(path.join(cwd, "scripts"));
  for (const file of ["ci-plan.ts", "ci-plan-core.ts"]) {
    copyFileSync(path.join(repoRoot, "scripts", file), path.join(cwd, "scripts", file));
  }
  git("init", "--quiet");
  const base = git("write-tree");
  function preplan(file: string) {
    writeFileSync(path.join(cwd, file), "changed\n");
    git("add", "--", file);
    const out = execFileSync(process.execPath, ["scripts/ci-plan.ts", "--preplan"], {
      cwd,
      env: { ...env, CI_DIFF_BASE: base, CI_DIFF_HEAD: git("write-tree") },
      encoding: "utf8",
    });
    return JSON.parse(out) as { docsOnly: boolean; changedCount: number; diffReliable: boolean };
  }
  assert.equal(preplan("README.md").docsOnly, true);
  const mixed = preplan("scripts/change.test.ts");
  assert.equal(mixed.diffReliable, true);
  assert.equal(mixed.docsOnly, false);
  assert.equal(mixed.changedCount, 2);
});

test("real repo pilot: PR #90 Amsterdam golden files classify as targeted-extended against actual Vitest configs", () => {
  const fastTests = listVitestFiles("vitest.fast.config.ts");
  const fullTests = listVitestFiles("vitest.config.ts");
  const goldenFiles = [
    "packages/builder/src/worlds/engines/street/three/amsterdam-golden-layout.test.ts",
    "packages/builder/src/worlds/engines/street/three/amsterdam-golden-session.test.ts",
  ];
  for (const file of goldenFiles) {
    assert.equal(fastTests.has(file), false, `${file} should be nightlyOnly (outside fastTests)`);
    assert.equal(fullTests.has(file), true, `${file} must exist in fullTests`);
  }
  const plan = planCi({
    eventName: "pull_request",
    diffReliable: true,
    changes: goldenFiles.map((file) => ({ status: "M", path: file })),
    fastTests,
    fullTests,
  });
  assert.equal(plan.mode, "targeted-extended");
  assert.equal(plan.config, "vitest.config.ts");
  assert.deepEqual(plan.files, goldenFiles);
  assert.equal(plan.needsBuilderBuild, false);
  assert.equal(plan.needsCliBuild, false);
});

test("real repo blockers: opt-in tests route safely to broad and folder-package requests builder and CLI builds", () => {
  const fastTests = listVitestFiles("vitest.fast.config.ts");
  const fullTests = listVitestFiles("vitest.config.ts");
  const readSource = (rel: string) => readFileSync(path.join(repoRoot, rel), "utf8");

  for (const optInFile of [
    "packages/noopolis/e2e/real-composed-run.test.ts",
    "packages/builder/src/workbench/inspector/city-jump.test.ts",
  ]) {
    const plan = planCi({
      eventName: "pull_request",
      diffReliable: true,
      changes: [{ status: "M", path: optInFile }],
      fastTests,
      fullTests,
      readSource,
    });
    assert.equal(plan.mode, "broad", `${optInFile} must not silently green-skip in targeted-fast`);
    assert.match(plan.reason, /^opt-in-test:/);
    assert.ok(plan.note.length > 0);
  }

  const folderPkg = "packages/noopolis/scripts/folder-package.test.ts";
  const folderPlan = planCi({
    eventName: "pull_request",
    diffReliable: true,
    changes: [{ status: "M", path: folderPkg }],
    fastTests,
    fullTests,
    readSource,
  });
  assert.equal(folderPlan.mode, "targeted-extended");
  assert.equal(folderPlan.config, "vitest.config.ts");
  assert.deepEqual(folderPlan.files, [folderPkg]);
  assert.equal(folderPlan.needsBuilderBuild, true);
  assert.equal(folderPlan.needsCliBuild, true);
});

test("verifyVitestJsonReport and runTargetedVitest reject all-skipped files and pass active assertions", (t) => {
  const cwd = "/repo";
  assert.doesNotThrow(() =>
    verifyVitestJsonReport(
      {
        testResults: [
          { name: "/repo/scripts/a.test.ts", assertionResults: [{ status: "passed" }] },
        ],
      },
      ["scripts/a.test.ts"],
      cwd,
    ),
  );
  assert.throws(
    () =>
      verifyVitestJsonReport(
        {
          testResults: [
            { name: "/repo/scripts/a.test.ts", assertionResults: [{ status: "skipped" }] },
          ],
        },
        ["scripts/a.test.ts"],
        cwd,
      ),
    /ran zero passing tests/,
  );
  assert.throws(
    () => verifyVitestJsonReport({ testResults: [] }, ["scripts/a.test.ts"], cwd),
    /did not execute/,
  );

  // Real negative proof: city-jump.test.ts skips 1/1 under default env and MUST fail runTargetedVitest.
  assert.throws(
    () => runTargetedVitest("vitest.fast.config.ts", ["packages/builder/src/workbench/inspector/city-jump.test.ts"]),
    /ran zero passing tests/,
  );

  // Real positive proof via exact CLI --run-targeted entrypoint.
  const dir = mkdtempSync(path.join(tmpdir(), "noopolis-ci-cli-"));
  t.onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const filesPath = path.join(dir, "files.txt");
  writeFileSync(filesPath, "scripts/workflows.test.ts\n");
  execFileSync(process.execPath, [path.join(repoRoot, "scripts/ci-plan.ts"), "--run-targeted"], {
    cwd: repoRoot,
    env: {
      ...process.env,
      TARGETED_CONFIG: "vitest.fast.config.ts",
      FILES_PATH: filesPath,
    },
    stdio: "pipe",
  });
});
