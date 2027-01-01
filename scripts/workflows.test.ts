import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "vitest";
import { parse } from "yaml";

interface WorkflowStep {
  name?: string;
  id?: string;
  uses?: string;
  run?: string;
  if?: string;
  env?: Record<string, unknown>;
  with?: Record<string, unknown>;
}

interface WorkflowJob {
  "runs-on"?: string;
  "timeout-minutes"?: number;
  needs?: string | string[];
  if?: string;
  outputs?: Record<string, string>;
  permissions?: Record<string, unknown>;
  environment?: { name?: string; url?: string };
  env?: Record<string, unknown>;
  strategy?: { "fail-fast"?: boolean; "max-parallel"?: number; matrix?: { shard?: string[]; files?: string } };
  steps?: WorkflowStep[];
}

interface WorkflowDoc {
  concurrency?: { group?: string; "cancel-in-progress"?: boolean };
  on?: {
    push?: { branches?: string[] };
    pull_request?: { types?: string[] } | null;
    pull_request_target?: unknown;
    merge_group?: unknown;
    workflow_dispatch?: unknown;
  };
  permissions?: Record<string, unknown>;
  jobs: Record<string, WorkflowJob>;
}

const workflows = new URL("../.github/workflows/", import.meta.url);
const files = readdirSync(workflows).filter(file => /\.ya?ml$/.test(file));

function parseWorkflow(file: string): WorkflowDoc {
  return parse(readFileSync(new URL(file, workflows), "utf8")) as WorkflowDoc;
}

for (const file of files) {
  test(`${file} keeps repository code off private machines and keeps benchmarks opt-in`, () => {
    const workflow = parseWorkflow(file);
    assert.deepEqual(workflow.permissions, { contents: "read" });
    if (file === "ci.yml") {
      assert.deepEqual(Object.keys(workflow.jobs).sort(), ["ci-status", "gate", "long", "test"]);
      assert.equal("merge_group" in (workflow.on ?? {}), true, "ci.yml must run on merge_group");
      const prTypes = workflow.on?.pull_request && typeof workflow.on.pull_request === "object"
        ? workflow.on.pull_request.types ?? []
        : [];
      assert.equal(prTypes.includes("edited"), false, "ci.yml must not trigger on pull_request edited");
      const gate = workflow.jobs.gate;
      const testJob = workflow.jobs.test;
      const ciStatus = workflow.jobs["ci-status"];
      assert.ok(gate && testJob && ciStatus);

      const gateSteps = gate.steps ?? [];
      assert.ok(typeof gate["timeout-minutes"] === "number" && gate["timeout-minutes"] >= 30, "gate needs >= 30m for slow extended tests");
      const preplanIndex = gateSteps.findIndex(s => s.run === "node scripts/ci-plan.ts --preplan");
      const typecheckIndex = gateSteps.findIndex(s => s.run === "pnpm typecheck");
      const planIndex = gateSteps.findIndex(s => s.run === "node scripts/ci-plan.ts --github-output");
      const lintIndex = gateSteps.findIndex(s => s.run === "node scripts/ci-plan.ts --run-lint");
      const depCheckIndex = gateSteps.findIndex(s => s.run === "pnpm lint:deps");
      const builderBuildIndex = gateSteps.findIndex(s => s.run === "pnpm --filter @noopolis/builder build");
      const websiteBuildIndex = gateSteps.findIndex(s => s.run === "pnpm --filter @noopolis/website build");
      const cliBuildIndex = gateSteps.findIndex(s => s.run === "pnpm --filter noopolis build");
      const targetedIndex = gateSteps.findIndex(s => s.run === "node scripts/ci-plan.ts --run-targeted");
      assert.ok(preplanIndex >= 0 && typecheckIndex > preplanIndex && planIndex > typecheckIndex);
      assert.ok(lintIndex > planIndex && depCheckIndex > planIndex);
      assert.ok(builderBuildIndex > planIndex && websiteBuildIndex > builderBuildIndex && cliBuildIndex > planIndex && targetedIndex > cliBuildIndex);
      assert.ok(gate.outputs?.mode, "gate job must expose mode output");

      assert.equal(testJob.needs, "gate");
      assert.equal(testJob.if, "needs.gate.outputs.mode == 'broad'");
      assert.equal(testJob.strategy?.["fail-fast"], true);
      assert.deepEqual(testJob.strategy?.matrix?.shard, ["1/4", "2/4", "3/4", "4/4"]);
      const testSteps = testJob.steps ?? [];
      assert.deepEqual(testSteps.filter(s => s.run === "pnpm typecheck"), []);
      assert.deepEqual(testSteps.filter(s => s.run?.startsWith("pnpm test:fast")), [
        { run: "pnpm test:fast --shard=${{ matrix.shard }}" },
      ]);
      const ffmpegCacheIndex = testSteps.findIndex(s => s.uses?.startsWith("actions/cache@"));
      const ffmpegIndex = testSteps.findIndex(s => s.name === "Ensure FFmpeg is installed");
      const fastTestIndex = testSteps.findIndex(s => s.run?.startsWith("pnpm test:fast"));
      assert.ok(ffmpegCacheIndex >= 0 && ffmpegIndex > ffmpegCacheIndex && ffmpegIndex < fastTestIndex, "ci.yml test job must restore cache and install pinned FFmpeg before pnpm test:fast");
      const ffmpegRun = testSteps[ffmpegIndex]?.run ?? "";
      assert.equal(ffmpegRun, "node scripts/ci-ffmpeg.ts");
      assert.doesNotMatch(ffmpegRun, /apt-get/);

      const longJob = workflow.jobs.long;
      assert.equal(longJob?.needs, "gate", "long tests start with the shards, not after them");
      assert.equal(longJob.if, "needs.gate.outputs.mode == 'broad' && needs.gate.outputs.long_count != '0'");
      assert.equal(longJob.strategy?.matrix?.files, "${{ fromJSON(needs.gate.outputs.long_groups) }}");
      assert.equal(longJob.steps?.at(-1)?.env?.LONG_FILES, "${{ matrix.files }}");
      assert.match(longJob.steps?.at(-1)?.run ?? "", /^node scripts\/ci-plan\.ts --run-targeted$/m);

      const otherJobs = Object.keys(workflow.jobs).filter(name => name !== "ci-status").sort();
      const statusNeeds = Array.isArray(ciStatus.needs) ? [...ciStatus.needs].sort() : [ciStatus.needs];
      assert.deepEqual(statusNeeds, otherJobs, "ci-status must wait for every other job in ci.yml");
      assert.equal(ciStatus.if, "always()", "ci-status must always run even when an upstream job fails or cancels");
      const statusStep = (ciStatus.steps ?? []).find(s => typeof s.run === "string");
      assert.ok(statusStep?.run);
      assert.equal(statusStep.env?.GATE_RESULT, "${{ needs.gate.result }}");
      assert.equal(statusStep.env?.GATE_MODE, "${{ needs.gate.outputs.mode }}");
      assert.equal(statusStep.env?.TEST_RESULT, "${{ needs.test.result }}");
      assert.equal(statusStep.env?.LONG_RESULT, "${{ needs.long.result }}");
      assert.equal(statusStep.env?.LONG_COUNT, "${{ needs.gate.outputs.long_count }}");

      for (const job of Object.values(workflow.jobs)) {
        for (const step of job.steps ?? []) {
          if (step.uses) assert.match(step.uses, /@[0-9a-f]{40}$/);
          if (step.run) {
            assert.doesNotMatch(step.run, /\$\{\{\s*(?:github\.event|steps\.|needs\.|secrets\.)/, "avoid interpolating untrusted or secret expressions in shell");
          }
        }
      }
    }
    if (file === "pr-text.yml") {
      assert.deepEqual(Object.keys(workflow.jobs), ["pr-text"]);
      const prTypes = workflow.on?.pull_request && typeof workflow.on.pull_request === "object"
        ? [...(workflow.on.pull_request.types ?? [])].sort()
        : [];
      assert.deepEqual(prTypes, ["edited", "opened", "reopened", "synchronize"]);
      assert.equal("merge_group" in (workflow.on ?? {}), true, "pr-text.yml must run on merge_group");
      assert.equal(workflow.on?.pull_request_target, undefined);
      const prTextJob = workflow.jobs["pr-text"];
      assert.ok(prTextJob);
      const steps = prTextJob.steps ?? [];
      assert.equal(steps.some(s => s.uses?.startsWith("actions/checkout@") && s.with?.["fetch-depth"] === 0), true);
      assert.equal(steps.some(s => s.run === "node scripts/commit-policy.ts --pr-gate"), true);
      for (const step of steps) {
        if (step.uses) assert.match(step.uses, /@[0-9a-f]{40}$/);
        if (step.run) assert.doesNotMatch(step.run, /\$\{\{\s*(?:github\.event|steps\.|needs\.|secrets\.)/);
      }
    }
    if (file === "full.yml") {
      assert.deepEqual(Object.keys(workflow.jobs).sort(), ["build", "summary", "test"]);
      assert.equal("merge_group" in (workflow.on ?? {}), false, "full.yml must not run on merge_group");
      const buildJob = workflow.jobs.build;
      const testJob = workflow.jobs.test;
      const summaryJob = workflow.jobs.summary;
      assert.ok(buildJob && testJob && summaryJob);

      const buildSteps = buildJob.steps ?? [];
      assert.ok(buildSteps.some(s => s.run === "pnpm build"));
      assert.ok(buildSteps.some(s => s.run === "pnpm lint:deps"));
      assert.ok(buildSteps.some(s => s.run === "pnpm lint"));
      assert.ok(buildSteps.some(s => s.run === "pnpm typecheck"));

      assert.equal(workflow.concurrency?.["cancel-in-progress"], true);
      assert.equal(workflow.concurrency?.group, "verify-${{ github.ref }}");
      assert.equal(testJob.needs, "build");
      assert.equal(testJob.strategy?.["fail-fast"], false);
      assert.equal(testJob.strategy?.["max-parallel"], 8);
      assert.ok(Array.isArray(testJob.strategy?.matrix?.shard) && testJob.strategy.matrix.shard.length >= 4);
      const parts = testJob.strategy.matrix.shard.length;
      assert.deepEqual(testJob.strategy.matrix.shard, Array.from({ length: parts }, (_, i) => `${i + 1}/${parts}`));
      assert.ok(summaryJob.steps?.some((step) => step.env?.EXPECTED_SHARDS === String(parts)), "the summary waits for every part");
      const testSteps = testJob.steps ?? [];
      const ffmpegCacheIndex = testSteps.findIndex(s => s.uses?.startsWith("actions/cache@"));
      const ffmpegIndex = testSteps.findIndex(s => s.name === "Ensure FFmpeg is installed");
      const browserTestIndex = testSteps.findIndex(s => s.run === "node scripts/run-nightly-shard.ts");
      assert.ok(ffmpegCacheIndex >= 0 && ffmpegIndex > ffmpegCacheIndex && ffmpegIndex < browserTestIndex, "full.yml test job must restore cache and install pinned FFmpeg before running tests");
      const shardStep = testSteps[browserTestIndex];
      assert.equal(shardStep?.env?.SHARD, "${{ matrix.shard }}");
      assert.equal(shardStep?.env?.NIGHTLY_FILES, "${{ inputs.files }}");
      const ffmpegRun = testSteps[ffmpegIndex]?.run ?? "";
      assert.equal(ffmpegRun, "node scripts/ci-ffmpeg.ts");
      assert.doesNotMatch(ffmpegRun, /apt-get/);

      assert.deepEqual(summaryJob.needs, ["build", "test"]);
      assert.equal(summaryJob.if, "always()");
      assert.ok((summaryJob.steps ?? []).some(s => s.run === "node scripts/summarize-nightly.ts test-results"));

      for (const job of Object.values(workflow.jobs)) {
        for (const step of job.steps ?? []) {
          if (step.uses) assert.match(step.uses, /@[0-9a-f]{40}$/);
          if (step.run) {
            assert.doesNotMatch(step.run, /\$\{\{\s*(?:github\.event|steps\.|needs\.|secrets\.)/, "avoid interpolating untrusted or secret expressions in shell");
          }
        }
      }
    }
    if (file === "pages.yml") {
      assert.deepEqual(Object.keys(workflow.jobs).sort(), ["build", "deploy", "verify"]);
      assert.deepEqual(workflow.on?.push?.branches, ["main"]);
      assert.equal("workflow_dispatch" in (workflow.on ?? {}), true);
      assert.equal("merge_group" in (workflow.on ?? {}), false, "pages.yml must not run on merge_group");
      assert.equal(workflow.on?.pull_request, undefined);
      assert.equal(workflow.on?.pull_request_target, undefined);
      const buildSteps = workflow.jobs.build?.steps ?? [];
      assert.equal(buildSteps.at(-1)?.with?.path, "website/dist");
      const buildIndex = buildSteps.findIndex(s => s.run === "pnpm build");
      const writeIndex = buildSteps.findIndex(s => s.run === "node scripts/pages-release-marker.ts --write");
      const verifyIndex = buildSteps.findIndex(s => s.run === "node scripts/pages-release-marker.ts --verify");
      assert.ok(buildIndex >= 0 && writeIndex > buildIndex && verifyIndex > writeIndex);
      assert.equal(verifyIndex, buildSteps.length - 2);
      assert.equal(buildSteps[writeIndex]?.env?.RELEASE_COMMIT, "${{ github.sha }}");
      assert.equal(buildSteps[verifyIndex]?.env?.RELEASE_COMMIT, "${{ github.sha }}");
      assert.equal(workflow.jobs.deploy?.outputs?.page_url, "${{ steps.publish.outputs.page_url }}");
      const verifyJob = workflow.jobs.verify;
      assert.ok(verifyJob);
      assert.equal(verifyJob.needs, "deploy");
      const verifyLiveStep = (verifyJob.steps ?? []).find(s => s.run === "node scripts/pages-release-marker.ts --verify-live");
      assert.ok(verifyLiveStep, "pages.yml verify job must check live release.json");
      assert.equal(verifyLiveStep.env?.RELEASE_COMMIT, "${{ github.sha }}");
      assert.equal(verifyLiveStep.env?.PAGES_URL, "${{ needs.deploy.outputs.page_url }}");
      for (const job of Object.values(workflow.jobs)) {
        for (const step of job.steps ?? []) {
          if (step.uses) {
            assert.match(step.uses, /@[0-9a-f]{40}$/);
          }
          if (step.run) {
            assert.doesNotMatch(step.run, /\$\{\{\s*(?:github\.event|steps\.|needs\.|secrets\.)/);
          }
        }
      }
    }
    for (const [name, job] of Object.entries(workflow.jobs)) {
      assert.equal(job["runs-on"], "ubuntu-24.04");
      if (file === "pages.yml" && name === "deploy") {
        assert.equal(job.needs, "build");
        assert.deepEqual(job.permissions, { pages: "write", "id-token": "write" });
        assert.equal(job.environment?.name, "github-pages");
        assert.deepEqual(job.steps, [{
          name: "Deploy to GitHub Pages",
          id: "publish",
          uses: "actions/deploy-pages@368f82528645a54fb793d4d04e342629a3f51346",
        }]);
      } else {
        assert.equal(job.permissions, undefined);
      }
      const jobEnv = job.env ?? {};
      assert.equal(jobEnv.NOOPOLIS_BENCHMARKS, undefined);
      assert.equal(jobEnv.NOOPOLIS_GPU, undefined);
      const steps = job.steps ?? [];
      for (const step of steps) {
        const stepEnv = step.env ?? {};
        assert.equal(stepEnv.NOOPOLIS_BENCHMARKS, undefined);
        assert.equal(stepEnv.NOOPOLIS_GPU, undefined);
        const run = step.run ?? "";
        assert.doesNotMatch(run, /NOOPOLIS_BENCHMARKS|NOOPOLIS_GPU|load-budget|long-tasks|body-looks-rush|crowd-flow-timing|rush-frames|--benchmarks/);
      }
    }
  });
}

test("ci-status fails on any failed, cancelled, or wrongly skipped upstream job", () => {
  const workflow = parseWorkflow("ci.yml");
  const script = workflow.jobs["ci-status"]?.steps?.find(s => typeof s.run === "string")?.run;
  assert.ok(script, "ci-status script must exist");
  const runCase = (env: { GATE_RESULT: string; GATE_MODE: string; TEST_RESULT: string; LONG_RESULT?: string; LONG_COUNT?: string }) =>
    spawnSync("bash", ["-euo", "pipefail", "-c", script], {
      env: { PATH: process.env.PATH ?? "", LONG_RESULT: "skipped", LONG_COUNT: "0", ...env },
      encoding: "utf8",
    });

  const broad = { GATE_RESULT: "success", GATE_MODE: "broad", TEST_RESULT: "success" };
  const passingCases = [
    { ...broad, LONG_RESULT: "success", LONG_COUNT: "3" },
    { GATE_RESULT: "success", GATE_MODE: "broad", TEST_RESULT: "success" },
    { GATE_RESULT: "success", GATE_MODE: "docs-only", TEST_RESULT: "skipped" },
    { GATE_RESULT: "success", GATE_MODE: "targeted-fast", TEST_RESULT: "skipped" },
    { GATE_RESULT: "success", GATE_MODE: "targeted-extended", TEST_RESULT: "skipped" },
  ];
  for (const c of passingCases) {
    const res = runCase(c);
    assert.equal(res.status, 0, `expected pass for ${JSON.stringify(c)}, got stderr: ${res.stderr}`);
  }

  const failingCases = [
    ...["failure", "cancelled", "skipped", ""].map(LONG_RESULT => ({ ...broad, LONG_RESULT, LONG_COUNT: "3" })),
    ...["failure", "cancelled", ""].map(LONG_RESULT => ({ ...broad, LONG_RESULT, LONG_COUNT: "0" })),
    { ...broad, LONG_RESULT: "skipped", LONG_COUNT: "" },
    { GATE_RESULT: "", GATE_MODE: "broad", TEST_RESULT: "success" },
    { GATE_RESULT: "", GATE_MODE: "targeted-fast", TEST_RESULT: "skipped" },
    { GATE_RESULT: "failure", GATE_MODE: "broad", TEST_RESULT: "skipped" },
    { GATE_RESULT: "cancelled", GATE_MODE: "broad", TEST_RESULT: "skipped" },
    { GATE_RESULT: "skipped", GATE_MODE: "docs-only", TEST_RESULT: "skipped" },
    { GATE_RESULT: "success", GATE_MODE: "broad", TEST_RESULT: "" },
    { GATE_RESULT: "success", GATE_MODE: "broad", TEST_RESULT: "failure" },
    { GATE_RESULT: "success", GATE_MODE: "broad", TEST_RESULT: "cancelled" },
    { GATE_RESULT: "success", GATE_MODE: "broad", TEST_RESULT: "skipped" },
    { GATE_RESULT: "success", GATE_MODE: "docs-only", TEST_RESULT: "" },
    { GATE_RESULT: "success", GATE_MODE: "docs-only", TEST_RESULT: "failure" },
    { GATE_RESULT: "success", GATE_MODE: "targeted-fast", TEST_RESULT: "" },
    { GATE_RESULT: "success", GATE_MODE: "targeted-fast", TEST_RESULT: "cancelled" },
    { GATE_RESULT: "success", GATE_MODE: "targeted-extended", TEST_RESULT: "" },
    { GATE_RESULT: "success", GATE_MODE: "targeted-extended", TEST_RESULT: "failure" },
    { GATE_RESULT: "success", GATE_MODE: "", TEST_RESULT: "skipped" },
    { GATE_RESULT: "success", GATE_MODE: "unknown", TEST_RESULT: "skipped" },
  ];
  for (const c of failingCases) {
    const res = runCase(c);
    assert.equal(res.status, 1, `expected failure for ${JSON.stringify(c)}`);
  }
});

test("root typecheck script scopes the 6144 MiB heap limit to local tsc -b", () => {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
    scripts?: Record<string, string>;
  };
  const typecheck = pkg.scripts?.typecheck ?? "";
  assert.equal(typecheck, "pnpm generate && node --max-old-space-size=6144 ./node_modules/typescript/bin/tsc -b");
  assert.doesNotMatch(typecheck, /NODE_OPTIONS=/);
});
