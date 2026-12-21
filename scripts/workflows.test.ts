import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
  needs?: string;
  permissions?: Record<string, unknown>;
  environment?: { name?: string; url?: string };
  env?: Record<string, unknown>;
  strategy?: { matrix?: { shard?: string[] } };
  steps?: WorkflowStep[];
}

interface WorkflowDoc {
  on?: {
    push?: { branches?: string[] };
    pull_request?: unknown;
    pull_request_target?: unknown;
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

function runShellStep(script: string, env: Record<string, string>): void {
  execFileSync("bash", ["-euo", "pipefail", "-c", script], {
    env: { ...process.env, ...env },
    stdio: "pipe",
  });
}

for (const file of files) {
  test(`${file} keeps repository code off private machines and keeps benchmarks opt-in`, () => {
    const workflow = parseWorkflow(file);
    assert.deepEqual(workflow.permissions, { contents: "read" });
    if (file === "ci.yml") {
      const job = workflow.jobs.check;
      assert.ok(job);
      const shards = job.strategy?.matrix?.shard;
      assert.deepEqual(shards, ["1/4", "2/4", "3/4", "4/4"]);
      const steps = job.steps ?? [];
      assert.deepEqual(steps.filter(s => s.run?.startsWith("pnpm test:fast")), [
        { run: "pnpm test:fast --shard=${{ matrix.shard }}" },
      ]);
      assert.deepEqual(steps.filter(s => s.run === "pnpm typecheck"), [
        { run: "pnpm typecheck", if: "strategy.job-index == 0" },
      ]);
    }
    if (file === "pages.yml") {
      assert.deepEqual(Object.keys(workflow.jobs).sort(), ["build", "deploy"]);
      assert.deepEqual(workflow.on?.push?.branches, ["gh-pages"]);
      assert.equal("workflow_dispatch" in (workflow.on ?? {}), true);
      assert.equal(workflow.on?.pull_request, undefined);
      assert.equal(workflow.on?.pull_request_target, undefined);
      const buildSteps = workflow.jobs.build?.steps ?? [];
      assert.equal(buildSteps.at(-1)?.with?.path, "website/dist");
      const buildIndex = buildSteps.findIndex(s => s.run === "pnpm build");
      const writeIndex = buildSteps.findIndex(s => s.name === "Write the release marker");
      const checkIndex = buildSteps.findIndex(s => s.name === "Check the published files");
      const validateIndex = buildSteps.findIndex(s => s.name === "Validate the release marker");
      assert.ok(buildIndex >= 0 && writeIndex > buildIndex && checkIndex > writeIndex && validateIndex > checkIndex);
      assert.equal(validateIndex, buildSteps.length - 2);
      assert.equal(buildSteps[writeIndex]?.env?.RELEASE_COMMIT, "${{ github.sha }}");
      assert.equal(buildSteps[checkIndex]?.env?.RELEASE_COMMIT, "${{ github.sha }}");
      assert.equal(buildSteps[validateIndex]?.env?.RELEASE_COMMIT, "${{ github.sha }}");
      assert.match(buildSteps[checkIndex]?.run ?? "", /website\/dist\/release\.json/);
      assert.match(buildSteps[checkIndex]?.run ?? "", /git rev-parse HEAD/);
      for (const job of Object.values(workflow.jobs)) {
        for (const step of job.steps ?? []) {
          if (step.uses) {
            assert.match(step.uses, /@[0-9a-f]{40}$/);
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

test("pages.yml release marker is minimal, deterministic and rejects mismatched or extra data", () => {
  const workflow = parseWorkflow("pages.yml");
  const buildSteps = workflow.jobs.build?.steps ?? [];
  const writeScript = buildSteps.find(s => s.name === "Write the release marker")?.run;
  const validateScript = buildSteps.find(s => s.name === "Validate the release marker")?.run;
  assert.ok(writeScript && validateScript);

  const commit = "3cd04cab61234567890abcdef1234567890abcde";
  const dir = mkdtempSync(join(tmpdir(), "noopolis-pages-marker-"));
  try {
    const landingHtml = '<!doctype html><script type="module" src="/_astro/index.aaa111.js"></script>\n';
    const builderHtml = '<!doctype html><script type="module" src="/builder/assets/index-bbb222.js"></script>\n';
    mkdirSync(join(dir, "builder"), { recursive: true });
    writeFileSync(join(dir, "index.html"), landingHtml);
    writeFileSync(join(dir, "builder", "index.html"), builderHtml);

    runShellStep(writeScript, { DIST_DIR: dir, RELEASE_COMMIT: commit });
    const firstMarker = readFileSync(join(dir, "release.json"), "utf8");
    runShellStep(writeScript, { DIST_DIR: dir, RELEASE_COMMIT: commit });
    const secondMarker = readFileSync(join(dir, "release.json"), "utf8");
    assert.equal(secondMarker, firstMarker);

    const parsed = JSON.parse(firstMarker) as {
      schema: string;
      commit: string;
      entries: Record<string, string>;
    };
    assert.deepEqual(Object.keys(parsed), ["schema", "commit", "entries"]);
    assert.equal(parsed.schema, "noopolis.pages-release.v1");
    assert.equal(parsed.commit, commit);
    assert.deepEqual(parsed.entries, {
      "builder/index.html": createHash("sha256").update(builderHtml).digest("hex"),
      "index.html": createHash("sha256").update(landingHtml).digest("hex"),
    });

    runShellStep(validateScript, { DIST_DIR: dir, RELEASE_COMMIT: commit });

    // Negative: malformed commit SHA fails marker generation.
    assert.throws(() => runShellStep(writeScript, { DIST_DIR: dir, RELEASE_COMMIT: "3cd04cab6" }));

    // Negative: mismatched commit SHA fails validation.
    assert.throws(() =>
      runShellStep(validateScript, {
        DIST_DIR: dir,
        RELEASE_COMMIT: "0000000000000000000000000000000000000000",
      }),
    );

    // Negative: unrelated metadata field fails validation.
    writeFileSync(
      join(dir, "release.json"),
      `${JSON.stringify({ ...parsed, builtAt: "2026-12-21T00:00:00Z" }, null, 2)}\n`,
    );
    assert.throws(() => runShellStep(validateScript, { DIST_DIR: dir, RELEASE_COMMIT: commit }));

    // Negative: stale or modified entry HTML after marker generation fails validation.
    writeFileSync(join(dir, "release.json"), firstMarker);
    writeFileSync(join(dir, "builder", "index.html"), `${builderHtml}<!-- stale -->`);
    assert.throws(() => runShellStep(validateScript, { DIST_DIR: dir, RELEASE_COMMIT: commit }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
