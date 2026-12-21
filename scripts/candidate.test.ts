import { test, expect } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { passedCases, browserFiles, fingerprint } from "./candidate.ts";

const file = "packages/builder/src/app/v33-shell-browser.test.ts";
test("never run a broad suite or an unintended path", () => {
  expect(browserFiles([file])).toEqual([file]);
  for (const bad of [[], ["."], ["--all"], ["packages/builder/../other-browser.test.ts"], ["scripts/x.test.ts"]]) {
    expect(() => browserFiles(bad)).toThrow();
  }
});
test("a green exit with missing, empty or skipped checks is not proof", () => {
  const result = (status: string) => ({ name: path.resolve(file), status: "passed", assertionResults: [{ status }] });
  expect(passedCases(process.cwd(), [file], [result("passed")])).toBe(1);
  for (const rows of [[], [result("pending")], [result("failed")], [{ ...result("passed"), assertionResults: [] }]]) {
    expect(() => passedCases(process.cwd(), [file], rows)).toThrow();
  }
});
test("a change to a served asset invalidates the build even if the entry page is unchanged", () => {
  const folder = mkdtempSync(path.join(tmpdir(), "builder-test-"));
  try {
    writeFileSync(path.join(folder, "index.html"), "page");
    writeFileSync(path.join(folder, "body.glb"), "v1");
    const before = fingerprint(folder);
    writeFileSync(path.join(folder, "body.glb"), "v2");
    expect(fingerprint(folder)).not.toBe(before);
  } finally { rmSync(folder, { recursive: true }); }
});
