import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { test } from "vitest";
import {
  ensureStaticFfmpeg,
  exportToGithubPath,
  FFMPEG_SOURCES,
  type FfmpegSource,
} from "./ci-ffmpeg.ts";

function sha256(buf: Buffer): string {
  return createHash("sha256").update(buf).digest("hex");
}

test("FFMPEG_SOURCES pins at least two independent sources with valid SHA-256 hashes", () => {
  assert.ok(FFMPEG_SOURCES.length >= 2);
  const hosts = new Set<string>();
  for (const source of FFMPEG_SOURCES) {
    assert.match(source.ffmpeg.sha256, /^[0-9a-f]{64}$/);
    assert.match(source.ffprobe.sha256, /^[0-9a-f]{64}$/);
    hosts.add(new URL(source.ffmpeg.url).pathname.split("/").slice(0, 3).join("/"));
  }
  assert.ok(hosts.size >= 2, "must have at least two distinct pinned release repositories");
});

test("ensureStaticFfmpeg uses cache hit without downloading, verifies SHA-256, and falls back to second source", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "noopolis-ffmpeg-test-"));
  try {
    const ffmpegGz = gzipSync(Buffer.from("#!/bin/sh\necho ffmpeg\n"));
    const ffprobeGz = gzipSync(Buffer.from("#!/bin/sh\necho ffprobe\n"));
    const sources: FfmpegSource[] = [
      {
        name: "primary",
        ffmpeg: { url: "https://primary.test/ffmpeg.gz", sha256: sha256(ffmpegGz), format: "gz" },
        ffprobe: { url: "https://primary.test/ffprobe.gz", sha256: sha256(ffprobeGz), format: "gz" },
      },
      {
        name: "fallback",
        ffmpeg: { url: "https://fallback.test/ffmpeg.gz", sha256: sha256(ffmpegGz), format: "gz" },
        ffprobe: { url: "https://fallback.test/ffprobe.gz", sha256: sha256(ffprobeGz), format: "gz" },
      },
    ];

    // Primary returns bad hash -> must refuse and succeed via fallback.
    const cacheDir = path.join(dir, "cache");
    const downloads: string[] = [];
    const verified: string[] = [];
    const res = await ensureStaticFfmpeg(cacheDir, sources, {
      download: (url, dest) => {
        downloads.push(url);
        if (url.startsWith("https://primary.test/")) writeFileSync(dest, Buffer.from("corrupted"));
        else writeFileSync(dest, url.includes("ffprobe") ? ffprobeGz : ffmpegGz);
      },
      extractZip: () => { throw new Error("unexpected zip"); },
      verifyBinary: (bin) => { verified.push(path.basename(bin)); },
    });
    assert.equal(res.cacheHit, false);
    assert.equal(res.source, "fallback");
    assert.deepEqual(downloads, [
      "https://primary.test/ffmpeg.gz",
      "https://fallback.test/ffmpeg.gz",
      "https://fallback.test/ffprobe.gz",
    ]);
    assert.deepEqual(verified, ["ffmpeg", "ffprobe"]);

    // Second call hits cache without any downloads.
    downloads.length = 0;
    const hit = await ensureStaticFfmpeg(cacheDir, sources, {
      download: () => { throw new Error("should not download on cache hit"); },
      extractZip: () => { throw new Error("unexpected zip"); },
      verifyBinary: () => {},
    });
    assert.equal(hit.cacheHit, true);
    assert.equal(hit.source, "cache");

    // Export writes directory to GITHUB_PATH.
    const ghPath = path.join(dir, "gh-path");
    chmodSync(path.join(cacheDir, "ffmpeg"), 0o755);
    exportToGithubPath(cacheDir, { GITHUB_PATH: ghPath });
    assert.equal(readFileSync(ghPath, "utf8").trim(), cacheDir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
