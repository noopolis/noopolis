import { test, expect } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { passedCases, browserFiles, fingerprint, linkCandidateDist } from "./candidate.ts";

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

test("relative browser paths read the pinned build without copying or replacing an existing build", () => {
  const root = mkdtempSync(path.join(tmpdir(), "builder-links-"));
  try {
    const src = path.join(root, "src"), cache = path.join(root, "candidate");
    const local = path.join(src, "packages", "builder", "dist");
    mkdirSync(path.dirname(local), { recursive: true });
    mkdirSync(cache);
    writeFileSync(path.join(cache, "offline.html"), "pinned");
    linkCandidateDist(src, cache);
    expect(readFileSync(path.join(local, "offline.html"), "utf8")).toBe("pinned");
    expect(() => linkCandidateDist(src, cache)).toThrow();
    rmSync(src, { recursive: true });
    expect(readFileSync(path.join(cache, "offline.html"), "utf8")).toBe("pinned");
  } finally { rmSync(root, { recursive: true, force: true }); }
});
