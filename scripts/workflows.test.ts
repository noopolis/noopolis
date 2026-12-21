import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "vitest";
import { parse } from "yaml";

const workflows = new URL("../.github/workflows/", import.meta.url);
const files = readdirSync(workflows).filter(file => /\.ya?ml$/.test(file));

for (const file of files) {
  test(`${file} keeps repository code off private machines`, () => {
    const workflow = parse(readFileSync(new URL(file, workflows), "utf8"));
    assert.deepEqual(workflow.permissions, { contents: "read" });
    for (const job of Object.values<Record<string, unknown>>(workflow.jobs)) {
      assert.equal(job["runs-on"], "ubuntu-24.04");
      assert.equal(job.permissions, undefined);
    }
  });
}
