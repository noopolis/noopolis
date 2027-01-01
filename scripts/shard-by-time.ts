// Deals the test files to the parts of a full run so that every part takes about as long. Vitest deals them by a hash of
// their names, which put 25 minutes of tests in one part and 63 in another. The times are those of the last full run
// (`node scripts/shard-times.ts <folder of its reports>`); a file without one counts as a short one.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BaseSequencer, type TestSpecification } from "vitest/node";

const root = fileURLToPath(new URL("../", import.meta.url));
/** Seconds by file, for the files that took at least `SHORT`. */
export type ShardTimes = Readonly<Record<string, number>>;
export const SHORT = 10;
/** What a file without a time counts for, and what starting any file takes, as measured on the GitHub machines. */
const UNKNOWN = 1, START = 1.5;

/** The parts, each a list of `names`: the longest first, always to the part with the least so far. Every name is in
 *  exactly one part, and every part of a run works out the same parts. */
export function dealByTime(names: readonly string[], times: ShardTimes, parts: number): string[][] {
  const dealt = Array.from({ length: parts }, () => ({ total: 0, names: [] as string[] }));
  const time = (name: string): number => START + (times[name] ?? UNKNOWN);
  for (const name of [...new Set(names)].sort((a, b) => time(b) - time(a) || (a < b ? -1 : 1))) {
    const least = dealt.reduce((a, b) => (b.total < a.total ? b : a));
    least.total += time(name);
    least.names.push(name);
  }
  return dealt.map((part) => part.names);
}

export class ShardByTime extends BaseSequencer {
  override async shard(files: TestSpecification[]): Promise<TestSpecification[]> {
    const { shard } = this.ctx.config;
    if (!shard) return files;
    const name = (file: TestSpecification): string => path.relative(root, file.moduleId).split(path.sep).join("/");
    const times = JSON.parse(readFileSync(path.join(root, "scripts/shard-times.json"), "utf8")) as ShardTimes;
    const mine = new Set(dealByTime(files.map(name), times, shard.count)[shard.index - 1]);
    return files.filter((file) => mine.has(name(file)));
  }
}
