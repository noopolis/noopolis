import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "vitest";
import { formatSummaryMarkdown, isNightlyGreen, summarizeReports } from "./summarize-nightly.ts";

test("summarizeReports aggregates shards and produces a short failed test list", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "nightly-summary-"));
  try {
    writeFileSync(path.join(dir, "shard-0.json"), JSON.stringify({
      numPassedTests: 10,
      numFailedTests: 0,
      numPendingTests: 2,
      testResults: [{ name: "/repo/packages/model/src/a.test.ts", status: "passed", assertionResults: [] }],
    }));
    writeFileSync(path.join(dir, "shard-1.json"), JSON.stringify({
      numPassedTests: 5,
      numFailedTests: 1,
      numPendingTests: 0,
      testResults: [
        {
          name: "/repo/packages/builder/scripts/b-browser.test.ts",
          status: "failed",
          assertionResults: [
            { fullName: "renders scene", status: "failed", failureMessages: ["AssertionError: mismatch\n  at line 10"] },
          ],
        },
        {
          name: "/repo/packages/builder/scripts/c-browser.test.ts",
          status: "failed",
          message: "Error: failed to import module",
          assertionResults: [],
        },
      ],
    }));

    const summary = summarizeReports(dir, "/repo");
    assert.equal(summary.shards, 2);
    assert.equal(summary.passed, 15);
    assert.equal(summary.failed, 1);
    assert.equal(summary.skipped, 2);
    assert.deepEqual(summary.failures, [
      { file: "packages/builder/scripts/b-browser.test.ts", test: "renders scene", reason: "AssertionError: mismatch" },
      { file: "packages/builder/scripts/c-browser.test.ts", test: "(file failed to load or run)", reason: "Error: failed to import module" },
    ]);

    const md = formatSummaryMarkdown(summary, { build: "success", test: "failure", expectedShards: 2 });
    assert.match(md, /Failed tests \(2\)/);
    assert.match(md, /`packages\/builder\/scripts\/b-browser\.test\.ts` > renders scene: AssertionError: mismatch/);
    assert.equal(isNightlyGreen(summary, { build: "success", test: "failure", expectedShards: 2 }), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("isNightlyGreen requires all expected shards and zero failures", () => {
  const clean = { shards: 10, passed: 100, failed: 0, skipped: 5, failures: [] };
  assert.equal(isNightlyGreen(clean, { build: "success", test: "success", expectedShards: 10 }), true);
  assert.equal(isNightlyGreen(clean, { build: "success", test: "success", expectedShards: 11 }), false);
  assert.equal(isNightlyGreen(clean, { build: "failure", test: "skipped", expectedShards: 10 }), false);
});
