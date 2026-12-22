import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const RELEASE_MARKER_SCHEMA = "noopolis.pages-release.v1";
export const RELEASE_MARKER_FILE = "release.json";
export const RELEASE_ENTRY_PATHS = ["builder/index.html", "index.html"] as const;

export type ReleaseEntryPath = (typeof RELEASE_ENTRY_PATHS)[number];

export interface PagesReleaseMarker {
  schema: typeof RELEASE_MARKER_SCHEMA;
  commit: string;
  entries: Record<ReleaseEntryPath, string>;
}

const FULL_SHA_PATTERN = /^[0-9a-f]{40}$/;

function assertFullCommitSha(commit: string): string {
  assert.match(commit, FULL_SHA_PATTERN, "RELEASE_COMMIT must be a 40-character lowercase hex SHA");
  return commit;
}

export function buildReleaseMarker(distDir: string, commit: string): PagesReleaseMarker {
  const validCommit = assertFullCommitSha(commit);
  const digestFor = (rel: ReleaseEntryPath): string => {
    const bytes = readFileSync(path.join(distDir, rel));
    assert.ok(bytes.length > 0, `Empty entry file: ${rel}`);
    return createHash("sha256").update(bytes).digest("hex");
  };
  return {
    schema: RELEASE_MARKER_SCHEMA,
    commit: validCommit,
    entries: {
      "builder/index.html": digestFor("builder/index.html"),
      "index.html": digestFor("index.html"),
    },
  };
}

export function formatReleaseMarker(marker: PagesReleaseMarker): string {
  return `${JSON.stringify(marker, null, 2)}\n`;
}

export function writeReleaseMarker(distDir: string, commit: string): PagesReleaseMarker {
  const marker = buildReleaseMarker(distDir, commit);
  writeFileSync(path.join(distDir, RELEASE_MARKER_FILE), formatReleaseMarker(marker));
  return marker;
}

export function verifyReleaseMarker(distDir: string, commit: string): PagesReleaseMarker {
  const expected = buildReleaseMarker(distDir, commit);
  const raw = readFileSync(path.join(distDir, RELEASE_MARKER_FILE), "utf8");
  const parsed: unknown = JSON.parse(raw);
  assert.deepEqual(parsed, expected);
  assert.equal(raw, formatReleaseMarker(expected));
  return expected;
}

function sha256Hex(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function isPagesReleaseMarker(value: unknown): value is PagesReleaseMarker {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if (JSON.stringify(Object.keys(record)) !== JSON.stringify(["schema", "commit", "entries"])) {
    return false;
  }
  if (record.schema !== RELEASE_MARKER_SCHEMA || typeof record.commit !== "string") return false;
  const entries = record.entries;
  if (!entries || typeof entries !== "object" || Array.isArray(entries)) return false;
  const entryMap = entries as Record<string, unknown>;
  return RELEASE_ENTRY_PATHS.every((rel) => typeof entryMap[rel] === "string" && entryMap[rel].length === 64);
}

async function fetchLiveBytes(url: string, requestTimeoutMs: number): Promise<{ status: number; bytes: Buffer }> {
  const res = await fetch(url, {
    headers: { "cache-control": "no-cache", pragma: "no-cache" },
    signal: AbortSignal.timeout(requestTimeoutMs),
  });
  return { status: res.status, bytes: Buffer.from(await res.arrayBuffer()) };
}

export async function verifyLiveReleaseMarker(opts: {
  readonly origin: string;
  readonly commit: string;
  readonly timeoutMs?: number;
  readonly intervalMs?: number;
  readonly requestTimeoutMs?: number;
}): Promise<PagesReleaseMarker> {
  const validCommit = assertFullCommitSha(opts.commit);
  const origin = opts.origin.trim().replace(/\/+$/, "");
  assert.match(origin, /^https?:\/\/.+/, "PAGES_URL must be an http(s) URL");
  const timeoutMs = opts.timeoutMs ?? 180_000;
  const intervalMs = opts.intervalMs ?? 5_000;
  const requestTimeoutMs = opts.requestTimeoutMs ?? 15_000;
  const deadline = Date.now() + timeoutMs;
  let lastError = "Live verification did not run";

  while (true) {
    try {
      const markerRes = await fetchLiveBytes(`${origin}/${RELEASE_MARKER_FILE}`, requestTimeoutMs);
      assert.equal(markerRes.status, 200, `GET /${RELEASE_MARKER_FILE} returned HTTP ${markerRes.status}`);
      const parsed: unknown = JSON.parse(markerRes.bytes.toString("utf8"));
      assert.ok(isPagesReleaseMarker(parsed), "Invalid release.json shape");
      assert.equal(
        parsed.commit,
        validCommit,
        `Live release.json commit ${parsed.commit} does not match expected ${validCommit}`,
      );

      const indexRes = await fetchLiveBytes(`${origin}/`, requestTimeoutMs);
      assert.equal(indexRes.status, 200, `GET / returned HTTP ${indexRes.status}`);
      assert.equal(sha256Hex(indexRes.bytes), parsed.entries["index.html"], "Live index.html digest mismatch");

      const builderRes = await fetchLiveBytes(`${origin}/builder/`, requestTimeoutMs);
      assert.equal(builderRes.status, 200, `GET /builder/ returned HTTP ${builderRes.status}`);
      assert.equal(
        sha256Hex(builderRes.bytes),
        parsed.entries["builder/index.html"],
        "Live builder/index.html digest mismatch",
      );
      return parsed;
    } catch (err: unknown) {
      lastError = err instanceof Error ? err.message : String(err);
      if (Date.now() >= deadline) {
        throw new Error(`Live release verification failed after ${timeoutMs}ms: ${lastError}`);
      }
      await new Promise((resolve) => setTimeout(resolve, Math.min(intervalMs, Math.max(10, deadline - Date.now()))));
    }
  }
}

interface CliArgs {
  readonly mode: "write" | "verify" | "verify-live";
  readonly distDir: string;
  readonly commit: string;
  readonly url: string;
  readonly timeoutMs: number;
  readonly intervalMs: number;
}

function parseCliArgs(argv: string[]): CliArgs {
  let mode: CliArgs["mode"] | undefined;
  let distDir = process.env.DIST_DIR || "website/dist";
  let commit = process.env.RELEASE_COMMIT || "";
  let url = process.env.PAGES_URL || "";
  let timeoutMs = Number(process.env.VERIFY_LIVE_TIMEOUT_MS || 180_000);
  let intervalMs = Number(process.env.VERIFY_LIVE_INTERVAL_MS || 5_000);
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--write") {
      mode = "write";
    } else if (arg === "--verify") {
      mode = "verify";
    } else if (arg === "--verify-live") {
      mode = "verify-live";
    } else if (arg === "--dist" && argv[i + 1]) {
      distDir = argv[i + 1] ?? distDir;
      i += 1;
    } else if (arg === "--commit" && argv[i + 1]) {
      commit = argv[i + 1] ?? commit;
      i += 1;
    } else if (arg === "--url" && argv[i + 1]) {
      url = argv[i + 1] ?? url;
      i += 1;
    } else if (arg === "--timeout-ms" && argv[i + 1]) {
      timeoutMs = Number(argv[i + 1]);
      i += 1;
    } else if (arg === "--interval-ms" && argv[i + 1]) {
      intervalMs = Number(argv[i + 1]);
      i += 1;
    } else {
      throw new Error(`Unknown argument: ${arg ?? ""}`);
    }
  }
  assert.ok(mode, "Specify --write, --verify, or --verify-live");
  return { mode, distDir, commit, url, timeoutMs, intervalMs };
}

async function runCli(): Promise<void> {
  const { mode, distDir, commit, url, timeoutMs, intervalMs } = parseCliArgs(process.argv.slice(2));
  if (mode === "write") {
    writeReleaseMarker(distDir, commit);
  } else if (mode === "verify") {
    verifyReleaseMarker(distDir, commit);
  } else {
    const marker = await verifyLiveReleaseMarker({ origin: url, commit, timeoutMs, intervalMs });
    console.log(`Live release verified: ${marker.commit} at ${url}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  });
}
