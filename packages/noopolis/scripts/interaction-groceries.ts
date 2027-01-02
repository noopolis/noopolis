// Blind readers to later purchases, evaluation results and source versions.
import { randomInt } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { auditBehavior } from "@noopolis/model";
import { readBehaviorRun } from "../server/headless-eval.ts";
import { groceryClips, groceryVotes } from "./grocery-review.ts";

const option = { type: "string" } as const;
const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  "before-checkout": { type: "boolean" }, "as-received": { type: "boolean" }, out: option, score: option, first: option, second: option,
} });
const sources = positionals.map(p => resolve(p));

if (values.score || values.first || values.second) {
  if (!values.score || !values.first || !values.second || sources.length || values.out || values["before-checkout"] || values["as-received"])
    throw Error("Usage: pnpm eval:groceries --score KEY.json --first VOTES1 --second VOTES2");
  const key: unknown = JSON.parse(await readFile(values.score, "utf8"));
  console.log(JSON.stringify(groceryVotes(key, values.first, values.second), null, 2));
} else {
  if (!values.out || !sources.length || new Set(sources.map(s => basename(s))).size !== sources.length)
    throw Error("Usage: pnpm eval:groceries RUN [RUN ...] [--before-checkout] [--as-received] --out NEW_DIRECTORY");
  const before = values["before-checkout"] ?? false;
  const rows: ReturnType<typeof groceryClips> = [];
  let pairs = 0;
  for (const source of sources) {
    const { trace } = await readBehaviorRun(source);
    const audit = auditBehavior(trace);
    pairs += before ? audit.review.beforeCheckout.length : audit.review.groceryMentions.length;
    for (const row of groceryClips(trace, audit, basename(source), before, values["as-received"])) rows.splice(randomInt(rows.length + 1), 0, row);
  }
  console.log(JSON.stringify({ runs: sources.length, pairs, cases: rows.length }));
  if (rows.length) {
    const out = resolve(values.out);
    const sheets = rows.map((x, i) => (i + 1) + ". " + x.text);
    const key = rows.map(({ event }, i) => ({ id: i + 1, ...event }));
    await mkdir(out, { mode: 0o700 });
    const options = { flag: "wx", mode: 0o600 };
    await writeFile(out + ".key.json", JSON.stringify(key, null, 2) + "\n", options);
    await writeFile(join(out, "first.txt"), sheets.join("\n") + "\n", options);
    await writeFile(join(out, "second.txt"), sheets.reverse().join("\n") + "\n", options);
  }
}
