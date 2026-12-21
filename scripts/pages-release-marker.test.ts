import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import {
  RELEASE_MARKER_FILE,
  RELEASE_MARKER_SCHEMA,
  verifyReleaseMarker,
  writeReleaseMarker,
} from "./pages-release-marker.ts";

const scriptPath = fileURLToPath(new URL("./pages-release-marker.ts", import.meta.url));
const sampleCommit = "3cd04cab61234567890abcdef1234567890abcde";

function createSampleDist(): { dir: string; landingHtml: string; builderHtml: string } {
  const dir = mkdtempSync(path.join(tmpdir(), "noopolis-pages-marker-"));
  const landingHtml = '<!doctype html><script type="module" src="/_astro/index.aaa111.js"></script>\n';
  const builderHtml = '<!doctype html><script type="module" src="/builder/assets/index-bbb222.js"></script>\n';
  mkdirSync(path.join(dir, "builder"), { recursive: true });
  writeFileSync(path.join(dir, "index.html"), landingHtml);
  writeFileSync(path.join(dir, "builder", "index.html"), builderHtml);
  return { dir, landingHtml, builderHtml };
}

test("pages-release-marker writes deterministic canonical JSON and verifies via CLI", () => {
  const { dir, landingHtml, builderHtml } = createSampleDist();
  try {
    execFileSync(process.execPath, [scriptPath, "--write"], {
      env: { ...process.env, DIST_DIR: dir, RELEASE_COMMIT: sampleCommit },
      stdio: "pipe",
    });
    const firstRaw = readFileSync(path.join(dir, RELEASE_MARKER_FILE), "utf8");

    execFileSync(process.execPath, [scriptPath, "--write", "--dist", dir, "--commit", sampleCommit], {
      stdio: "pipe",
    });
    const secondRaw = readFileSync(path.join(dir, RELEASE_MARKER_FILE), "utf8");
    assert.equal(secondRaw, firstRaw);

    const parsed = JSON.parse(firstRaw) as {
      schema: string;
      commit: string;
      entries: Record<string, string>;
    };
    assert.deepEqual(Object.keys(parsed), ["schema", "commit", "entries"]);
    assert.equal(parsed.schema, RELEASE_MARKER_SCHEMA);
    assert.equal(parsed.commit, sampleCommit);
    assert.deepEqual(parsed.entries, {
      "builder/index.html": createHash("sha256").update(builderHtml).digest("hex"),
      "index.html": createHash("sha256").update(landingHtml).digest("hex"),
    });

    execFileSync(process.execPath, [scriptPath, "--verify"], {
      env: { ...process.env, DIST_DIR: dir, RELEASE_COMMIT: sampleCommit },
      stdio: "pipe",
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("pages-release-marker rejects malformed SHA, extra metadata, non-canonical text and stale entries", () => {
  const { dir, builderHtml } = createSampleDist();
  try {
    assert.throws(() => writeReleaseMarker(dir, "3cd04cab6"));

    const marker = writeReleaseMarker(dir, sampleCommit);
    const markerPath = path.join(dir, RELEASE_MARKER_FILE);
    const validRaw = readFileSync(markerPath, "utf8");

    assert.throws(() => verifyReleaseMarker(dir, "0000000000000000000000000000000000000000"));

    writeFileSync(markerPath, `${JSON.stringify({ ...marker, builtAt: "2026-12-21T00:00:00Z" }, null, 2)}\n`);
    assert.throws(() => verifyReleaseMarker(dir, sampleCommit));

    writeFileSync(markerPath, JSON.stringify(marker));
    assert.throws(() => verifyReleaseMarker(dir, sampleCommit));

    writeFileSync(markerPath, validRaw);
    writeFileSync(path.join(dir, "builder", "index.html"), `${builderHtml}<!-- stale -->`);
    assert.throws(() => verifyReleaseMarker(dir, sampleCommit));

    writeFileSync(path.join(dir, "builder", "index.html"), "");
    assert.throws(() => writeReleaseMarker(dir, sampleCommit));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
