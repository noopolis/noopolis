// Writes scripts/shard-times.json from the JSON reports of a full run: node scripts/shard-times.ts <folder of reports>
import { globSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SHORT, type ShardTimes } from "./shard-by-time.ts";

interface Report { testResults: { name: string; assertionResults: { duration?: number | null }[] }[] }

/** Seconds of tests by file, for those that took at least `SHORT`. A report names a file by its path on the machine that
 *  ran it; the repository starts at the last folder that holds one of its top folders. */
export function timesOf(reports: readonly Report[]): ShardTimes {
  const seconds = new Map<string, number>();
  for (const { name, assertionResults } of reports.flatMap((report) => report.testResults)) {
    const file = /(?:^|\/)((?:packages|website|scripts)\/.*)$/.exec(name)?.[1];
    if (file) seconds.set(file, (seconds.get(file) ?? 0) + assertionResults.reduce((sum, test) => sum + (test.duration ?? 0), 0) / 1000);
  }
  return Object.fromEntries([...seconds].filter(([, time]) => time >= SHORT).map(([file, time]) => [file, Math.round(time)] as const).sort(([a], [b]) => (a < b ? -1 : 1)));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const folder = process.argv[2];
  if (!folder) throw Error("Name the folder that holds the reports of a full run.");
  const reports = globSync(path.join(folder, "**/shard-*.json")).map((file) => JSON.parse(readFileSync(file, "utf8")) as Report);
  writeFileSync(new URL("shard-times.json", import.meta.url), JSON.stringify(timesOf(reports), null, 1) + "\n");
}
