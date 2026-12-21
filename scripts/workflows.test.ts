import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "vitest";
import { parse } from "yaml";

const workflows = new URL("../.github/workflows/", import.meta.url);
const files = readdirSync(workflows).filter(file => /\.ya?ml$/.test(file));

for (const file of files) {
  test(`${file} keeps repository code off private machines and keeps benchmarks opt-in`, () => {
    const workflow = parse(readFileSync(new URL(file, workflows), "utf8"));
    assert.deepEqual(workflow.permissions, { contents: "read" });
    if (file === "ci.yml") {
      const job = workflow.jobs.check;
      const shards: string[] = job.strategy.matrix.shard;
      assert.deepEqual(shards, ["1/4", "2/4", "3/4", "4/4"]);
      const steps: { run?: string; if?: string }[] = job.steps;
      assert.deepEqual(steps.filter(s => s.run?.startsWith("pnpm test:fast")), [
        { run: "pnpm test:fast --shard=${{ matrix.shard }}" },
      ]);
      assert.deepEqual(steps.filter(s => s.run === "pnpm typecheck"), [
        { run: "pnpm typecheck", if: "strategy.job-index == 0" },
      ]);
    }
    if (file === "pages.yml") {
      assert.deepEqual(Object.keys(workflow.jobs).sort(), ["build", "deploy"]);
      assert.deepEqual(workflow.on.push.branches, ["gh-pages"]);
      assert.equal(workflow.on.pull_request, undefined);
      assert.equal(workflow.on.pull_request_target, undefined);
      assert.equal(workflow.jobs.build.steps.at(-1).with.path, "website/dist");
    }
    for (const [name, job] of Object.entries<Record<string, unknown>>(workflow.jobs)) {
      assert.equal(job["runs-on"], "ubuntu-24.04");
      if (file === "pages.yml" && name === "deploy") {
        assert.equal(job.needs, "build");
        assert.deepEqual(job.permissions, { pages: "write", "id-token": "write" });
        assert.equal(workflow.jobs.deploy.environment.name, "github-pages");
        assert.deepEqual(job.steps, [{
          name: "Deploy to GitHub Pages",
          id: "publish",
          uses: "actions/deploy-pages@368f82528645a54fb793d4d04e342629a3f51346",
        }]);
      } else {
        assert.equal(job.permissions, undefined);
      }
      const jobEnv = (job.env ?? {}) as Record<string, unknown>;
      assert.equal(jobEnv.NOOPOLIS_BENCHMARKS, undefined);
      assert.equal(jobEnv.NOOPOLIS_GPU, undefined);
      const steps = Array.isArray(job.steps) ? (job.steps as Record<string, unknown>[]) : [];
      for (const step of steps) {
        const stepEnv = (step.env ?? {}) as Record<string, unknown>;
        assert.equal(stepEnv.NOOPOLIS_BENCHMARKS, undefined);
        assert.equal(stepEnv.NOOPOLIS_GPU, undefined);
        const run = typeof step.run === "string" ? step.run : "";
        assert.doesNotMatch(run, /NOOPOLIS_BENCHMARKS|NOOPOLIS_GPU|load-budget|long-tasks|body-looks-rush|crowd-flow-timing|rush-frames|--benchmarks/);
      }
    }
  });
}
