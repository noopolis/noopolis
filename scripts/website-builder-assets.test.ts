import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { test } from "vitest";
import { categories } from "@noopolis/builder/presets";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const assetsModuleUrl = pathToFileURL(path.join(repoRoot, "website/scripts/builder-assets.ts")).href;

function runNode<T>(body: string): T {
  const out = execFileSync(process.execPath, ["--experimental-strip-types", "--input-type=module", "-e", body], {
    encoding: "utf8",
  }).trim();
  return JSON.parse(out) as T;
}

function runCheck(dist: string, src: string): { ok: boolean; error: string } {
  return runNode<{ ok: boolean; error: string }>(`
    import { assertFreshBuilderBuild } from ${JSON.stringify(assetsModuleUrl)};
    try {
      assertFreshBuilderBuild(${JSON.stringify(dist)}, [${JSON.stringify(src)}]);
      console.log(JSON.stringify({ ok: true, error: "" }));
    } catch (err) {
      console.log(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }));
    }
  `);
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

test("emitLibraryCategoryPages emits rooted static pages for all typed library categories only", (t) => {
  const out = mkdtempSync(path.join(tmpdir(), "noopolis-library-pages-"));
  t.onTestFinished(() => rmSync(out, { recursive: true, force: true }));

  const sampleLibraryHtml = [
    "<!doctype html><html><head>",
    '<link rel="preload" href="../assets/dm-sans-test.woff2" as="font" type="font/woff2" crossorigin>',
    '<script type="module" crossorigin src="../assets/index-test123.js"></script>',
    '<link rel="stylesheet" crossorigin href="../assets/style-test123.css">',
    "</head><body><div id=\"app\"></div></body></html>",
  ].join("\n");

  const ids = runNode<string[]>(`
    import { emitLibraryCategoryPages, LIBRARY_CATEGORY_IDS } from ${JSON.stringify(assetsModuleUrl)};
    await emitLibraryCategoryPages(${JSON.stringify(sampleLibraryHtml)}, ${JSON.stringify(out)}, LIBRARY_CATEGORY_IDS);
    console.log(JSON.stringify(LIBRARY_CATEGORY_IDS));
  `);

  const expected = categories.map(([id]) => id);
  assert.deepEqual(ids, expected);
  assert.ok(ids.includes("teams") && ids.includes("bodies"));

  for (const rel of ["library/index.html", ...expected.map((id) => `library/${id}/index.html`)]) {
    const html = readFileSync(path.join(out, rel), "utf8");
    assert.match(html, /href="\/builder\/assets\/dm-sans-test\.woff2"/, rel);
    assert.match(html, /src="\/builder\/assets\/index-test123\.js"/, rel);
    assert.match(html, /href="\/builder\/assets\/style-test123\.css"/, rel);
    assert.doesNotMatch(html, /"\.\.?\/assets\//, rel);
  }
  assert.equal(existsSync(path.join(out, "library", "not-a-category", "index.html")), false);
});

test("redirectHtml preserves query for internal builder routes and keeps fixed safe targets for governance bookmarks", () => {
  const result = runNode<{
    internal: string;
    governance: { from: string; to: string; preserveQuery?: boolean; html: string }[];
  }>(`
    import { GOVERNANCE_REDIRECTS, redirectHtml } from ${JSON.stringify(assetsModuleUrl)};
    console.log(JSON.stringify({
      internal: redirectHtml("/builder/library/", true),
      governance: GOVERNANCE_REDIRECTS.map((entry) => ({
        ...entry,
        html: redirectHtml(entry.to, entry.preserveQuery ?? true),
      })),
    }));
  `);

  assert.match(result.internal, /location\.replace\("\/builder\/library\/"\+location\.search\+location\.hash\)/);
  assert.deepEqual(
    result.governance.map(({ from, to, preserveQuery }) => ({ from, to, preserveQuery })),
    [
      { from: "constitution/index.html", to: "https://governance.noopolis.ai/constitution", preserveQuery: false },
      { from: "proposals/index.html", to: "https://governance.noopolis.ai/proposals", preserveQuery: false },
    ],
  );
  for (const entry of result.governance) {
    assert.match(entry.html, new RegExp(`content="0;url=${entry.to.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`));
    assert.match(entry.html, new RegExp(`<a href="${entry.to.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`));
    assert.match(entry.html, new RegExp(`location\\.replace\\(${JSON.stringify(entry.to).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\)`));
    assert.doesNotMatch(entry.html, /location\.search/);
    assert.doesNotMatch(entry.html, /location\.hash/);
  }
});

test("website public favicon matches the canonical Noopolis brand mark", () => {
  const brandMark = readFileSync(path.join(repoRoot, "packages/builder/src/assets/noopolis-mark.svg"), "utf8");
  const publicFavicon = readFileSync(path.join(repoRoot, "website/public/favicon.svg"), "utf8");
  assert.equal(publicFavicon, brandMark);
});
