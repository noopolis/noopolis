// Show a third person's response in context. Store the source map outside the observers' folder.
import { randomInt } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { auditBehavior, overheardClips } from "@noopolis/model";
import { readBehaviorRun } from "../server/headless-eval.ts";

const { values, positionals } = parseArgs({ allowPositionals: true, options: { out: { type: "string" } } });
const sources = positionals.map(p => resolve(p));
if (!values.out || !sources.length || new Set(sources).size !== sources.length) {
  throw Error("Usage: pnpm eval:overheard RUN [RUN ...] --out NEW_DIRECTORY");
}
const sample: (ReturnType<typeof overheardClips>[number] & { source: string })[] = [];
let clear = 0, presented = 0, shown = 0, spokeBack = 0, before = 0;
for (const source of sources) {
  const { trace } = await readBehaviorRun(source);
  const { overheard } = auditBehavior(trace).review;
  clear += overheard.clear;
  presented += overheard.presented;
  shown += overheard.entries.filter(e => e.targetShown).length;
  spokeBack += overheard.entries.filter(e => e.spokeBack).length;
  before += overheard.entries.filter(e => e.beforeTarget).length;
  for (const clip of overheardClips(trace, overheard)) {
    sample.splice(randomInt(sample.length + 1), 0, { source: basename(source), ...clip });
  }
}
console.log(JSON.stringify({ runs: sources.length, clear, presented, shown, spokeBack, before, clips: sample.length }));
if (sample.length) {
  const out = resolve(values.out);
  const sheets = sample.map((row, i) => "Clip " + (i + 1) + "\n" + row.text);
  const key = sample.map(({ source, event }, i) => ({ id: i + 1, source, event }));
  await mkdir(out, { mode: 0o700 });
  const options = { flag: "wx", mode: 0o600 };
  await writeFile(out + ".key.json", JSON.stringify(key, null, 2) + "\n", options);
  await writeFile(join(out, "first.txt"), sheets.join("\n\n") + "\n", options);
  await writeFile(join(out, "second.txt"), sheets.reverse().join("\n\n") + "\n", options);
}
