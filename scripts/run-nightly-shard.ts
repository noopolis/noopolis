import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export interface NightlyShardOptions {
  readonly shard: string;
  readonly shardIndex: number;
  readonly filesRaw: string;
}

export function parseNightlyFiles(raw: string): string[] {
  const seen = new Set<string>();
  for (const token of raw.split(/[\s,]+/)) {
    const trimmed = token.trim();
    if (trimmed) seen.add(trimmed);
  }
  return [...seen].sort();
}

export function parseShardSpec(shard: string): { index: number; total: number } {
  const match = /^(\d+)\/(\d+)$/.exec(shard.trim());
  if (!match) throw new Error(`Invalid SHARD spec: ${shard}`);
  const oneBased = Number(match[1]);
  const total = Number(match[2]);
  if (oneBased < 1 || total < 1 || oneBased > total) throw new Error(`Out-of-range SHARD spec: ${shard}`);
  return { index: oneBased - 1, total };
}

export function selectShardFiles(files: readonly string[], shardIndex: number, shardTotal: number): string[] {
  return files.filter((_, i) => i % shardTotal === shardIndex);
}

export function buildNightlyVitestArgs(options: NightlyShardOptions): string[] | null {
  const outputFile = `test-results/shard-${options.shardIndex}.json`;
  const common = ["test:browser", "--maxWorkers=1", "--reporter=default", "--reporter=json", `--outputFile=${outputFile}`];
  const files = parseNightlyFiles(options.filesRaw);
  if (files.length === 0) return [...common, `--shard=${options.shard}`];
  const { index, total } = parseShardSpec(options.shard);
  const selected = selectShardFiles(files, index, total);
  if (selected.length === 0) return null;
  return [...common, ...selected];
}

function writeEmptyReport(shardIndex: number): void {
  const dir = path.resolve("test-results");
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    path.join(dir, `shard-${shardIndex}.json`),
    JSON.stringify({ numPassedTests: 0, numFailedTests: 0, numPendingTests: 0, testResults: [] }),
    "utf8",
  );
}

function main(): void {
  const shard = process.env.SHARD ?? "1/1";
  const shardIndex = Number(process.env.SHARD_INDEX ?? "0");
  const filesRaw = process.env.NIGHTLY_FILES ?? "";
  const args = buildNightlyVitestArgs({ shard, shardIndex, filesRaw });
  if (!args) {
    console.log(`Shard ${shard}: no files assigned from NIGHTLY_FILES; skipping.`);
    writeEmptyReport(shardIndex);
    return;
  }
  const result = spawnSync("pnpm", args, { stdio: "inherit", env: process.env });
  process.exitCode = result.status ?? 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
