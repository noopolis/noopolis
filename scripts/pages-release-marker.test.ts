import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { test } from "vitest";
import {
  RELEASE_MARKER_FILE,
  RELEASE_MARKER_SCHEMA,
  verifyLiveReleaseMarker,
  verifyReleaseMarker,
  writeReleaseMarker,
} from "./pages-release-marker.ts";

const execFileAsync = promisify(execFile);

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

test("verifyLiveReleaseMarker polls until live release.json and entry digests match, and fails on stale commit", async () => {
  const landingHtml = "<!doctype html><title>Live landing</title>\n";
  const builderHtml = "<!doctype html><title>Live builder</title>\n";
  const staleCommit = "0000000000000000000000000000000000000000";
  let markerRequests = 0;
  let serveFresh = false;

  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url || "/", "http://127.0.0.1").pathname;
    if (pathname === "/release.json") {
      markerRequests += 1;
      const commit = serveFresh || markerRequests >= 2 ? sampleCommit : staleCommit;
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({
        schema: RELEASE_MARKER_SCHEMA,
        commit,
        entries: {
          "builder/index.html": createHash("sha256").update(builderHtml).digest("hex"),
          "index.html": createHash("sha256").update(landingHtml).digest("hex"),
        },
      }));
      return;
    }
    if (pathname === "/") {
      res.writeHead(200, { "content-type": "text/html" });
      res.end(landingHtml);
      return;
    }
    if (pathname === "/builder/") {
      res.writeHead(200, { "content-type": "text/html" });
      res.end(builderHtml);
      return;
    }
    res.writeHead(404).end();
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  try {
    const port = (server.address() as { port: number }).port;
    const origin = `http://127.0.0.1:${port}`;
    const verified = await verifyLiveReleaseMarker({
      origin,
      commit: sampleCommit,
      timeoutMs: 2_000,
      intervalMs: 25,
    });
    assert.equal(verified.commit, sampleCommit);
    assert.ok(markerRequests >= 2);

    serveFresh = true;
    await execFileAsync(process.execPath, [scriptPath, "--verify-live", "--timeout-ms", "2000", "--interval-ms", "25"], {
      env: { ...process.env, PAGES_URL: origin, RELEASE_COMMIT: sampleCommit },
    });

    await assert.rejects(
      () => verifyLiveReleaseMarker({
        origin,
        commit: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        timeoutMs: 120,
        intervalMs: 25,
      }),
      /Live release verification failed/,
    );
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
