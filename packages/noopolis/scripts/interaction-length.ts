// Separate the judgments before and after the next speaker's line becomes available.
import { randomInt } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { readBehaviorRun } from "../server/headless-eval.ts";
import { lengthOptions, lengthSheets } from "./reply-length.ts";
import { scoreChoices } from "./reply-votes.ts";

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  out: { type: "string" }, score: { type: "string" }, first: { type: "string" }, second: { type: "string" },
} });
if (values.score || values.first || values.second) {
  if (values.out || positionals.length || !values.score || !values.first || !values.second)
    throw Error("Usage: pnpm eval:length --score KEY.json --first VOTES1 --second VOTES2");
  const key: unknown = JSON.parse(await readFile(values.score, "utf8"));
  if (!Array.isArray(key)) throw Error("Expected an array of answers");
  const answers = (key as unknown[]).map((e, i) => {
    if (!e || typeof e !== "object" || !("n" in e) || e.n !== i + 1 || !("full" in e) || typeof e.full !== "string")
      throw Error("Invalid or unordered answer key");
    return e.full;
  });
  console.log(JSON.stringify(scoreChoices(answers, values.first, values.second)));
} else {
  const sources = positionals.map(p => resolve(p));
  if (!values.out || !sources.length || new Set(sources.map(s => basename(s))).size !== sources.length)
    throw Error("Usage: pnpm eval:length RUN [RUN ...] --out NEW_DIRECTORY");
  const sample: ReturnType<typeof lengthOptions> = [];
  let eligible = 0;
  for (const source of sources) {
    const { trace } = await readBehaviorRun(source);
    const choices = lengthOptions(trace, basename(source));
    eligible += choices.length;
    const selected = choices.length ? choices[randomInt(choices.length)] : undefined;
    if (selected) sample.splice(randomInt(sample.length + 1), 0, selected);
  }
  console.log(JSON.stringify({ sources: sources.length, eligible, selected: sample.length }));
  if (sample.length) {
    const dir = resolve(values.out), { key, sheet } = lengthSheets(sample, n => randomInt(n));
    await mkdir(dir, { mode: 0o700 });
    await writeFile(dir + ".key.json", JSON.stringify(key, null, 2) + "\n", { flag: "wx", mode: 0o600 });
    for (const view of ["lead", "next", "action"] as const) for (const second of [false, true]) {
      const file = view + (second ? "-second.txt" : "-first.txt");
      await writeFile(join(dir, file), sheet(second, view), { flag: "wx", mode: 0o600 });
    }
  }
}
