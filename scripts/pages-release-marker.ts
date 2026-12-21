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

function parseCliArgs(argv: string[]): { mode: "write" | "verify"; distDir: string; commit: string } {
  let mode: "write" | "verify" | undefined;
  let distDir = process.env.DIST_DIR || "website/dist";
  let commit = process.env.RELEASE_COMMIT || "";
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--write") {
      mode = "write";
    } else if (arg === "--verify") {
      mode = "verify";
    } else if (arg === "--dist" && argv[i + 1]) {
      distDir = argv[i + 1] ?? distDir;
      i += 1;
    } else if (arg === "--commit" && argv[i + 1]) {
      commit = argv[i + 1] ?? commit;
      i += 1;
    } else {
      throw new Error(`Unknown argument: ${arg ?? ""}`);
    }
  }
  assert.ok(mode, "Specify --write or --verify");
  return { mode, distDir, commit };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { mode, distDir, commit } = parseCliArgs(process.argv.slice(2));
  if (mode === "write") {
    writeReleaseMarker(distDir, commit);
  } else {
    verifyReleaseMarker(distDir, commit);
  }
}
