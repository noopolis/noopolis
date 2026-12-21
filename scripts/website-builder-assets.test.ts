import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { test } from "vitest";

const assetsModuleUrl = pathToFileURL(
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../website/scripts/builder-assets.ts"),
).href;

function runCheck(dist: string, src: string): { ok: boolean; error: string } {
  const code = `
    import { assertFreshBuilderBuild } from ${JSON.stringify(assetsModuleUrl)};
    try {
      assertFreshBuilderBuild(${JSON.stringify(dist)}, [${JSON.stringify(src)}]);
      console.log(JSON.stringify({ ok: true, error: "" }));
    } catch (err) {
      console.log(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }));
    }
  `;
  const out = execFileSync(process.execPath, ["--experimental-strip-types", "--input-type=module", "-e", code], {
    encoding: "utf8",
  }).trim();
  return JSON.parse(out) as { ok: boolean; error: string };
}

test("assertFreshBuilderBuild rejects missing or stale builder dist and ignores test-only edits", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "noopolis-builder-assets-"));
  t.onTestFinished(() => rmSync(root, { recursive: true, force: true }));

  const src = path.join(root, "src");
  const dist = path.join(root, "dist");
  mkdirSync(src, { recursive: true });
  mkdirSync(dist, { recursive: true });

  const sourceFile = path.join(src, "app.ts");
  const testFile = path.join(src, "app.test.ts");
  const indexHtml = path.join(dist, "index.html");

  const missing = runCheck(dist, src);
  assert.equal(missing.ok, false);
  assert.match(missing.error, /Build the builder first/);

  writeFileSync(sourceFile, "export const v = 1;\n");
  writeFileSync(indexHtml, '<script type="module" src="./assets/index-abc123.js"></script>');

  const older = new Date(Date.now() - 60_000);
  const newer = new Date(Date.now() - 10_000);
  utimesSync(indexHtml, older, older);
  utimesSync(sourceFile, newer, newer);
  const stale = runCheck(dist, src);
  assert.equal(stale.ok, false);
  assert.match(stale.error, /Builder dist is stale/);

  const freshest = new Date(Date.now() - 1_000);
  utimesSync(indexHtml, freshest, freshest);
  assert.equal(runCheck(dist, src).ok, true);

  // Editing a test file alone must not falsely mark the build stale.
  writeFileSync(testFile, "export {};\n");
  const afterBuild = new Date(Date.now() + 5_000);
  utimesSync(testFile, afterBuild, afterBuild);
  assert.equal(runCheck(dist, src).ok, true);
});
