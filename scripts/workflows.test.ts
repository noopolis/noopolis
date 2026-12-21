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
    for (const job of Object.values<Record<string, unknown>>(workflow.jobs)) {
      assert.equal(job["runs-on"], "ubuntu-24.04");
      assert.equal(job.permissions, undefined);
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
