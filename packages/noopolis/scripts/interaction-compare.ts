import { parseArgs } from "node:util";
import { compareRecordings } from "./compare-recordings.ts";

try {
  const { positionals: [left, right, ...extra], values: { ticks } } = parseArgs({
    allowPositionals: true, options: { ticks: { type: "string" } },
  });
  if (!left || !right || extra.length || (ticks !== undefined && !/^\d+$/u.test(ticks)))
    throw Error("Usage: pnpm eval:compare LEFT_RUN RIGHT_RUN [--ticks N]");
  const report = await compareRecordings(left, right, ticks === undefined ? undefined : Number(ticks));
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  console.error(error instanceof SyntaxError ? "Cannot parse a recording." : error instanceof Error ? error.message : "Comparison failed.");
  process.exitCode = 1;
}
