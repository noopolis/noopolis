// Relevance of a text to a later remark. Never export a prompt or a role label.
import { randomInt } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { auditBehavior } from "@noopolis/model";
import { readBehaviorRun } from "../server/headless-eval.ts";
import { textClips, textVotes, type TextClip } from "./text-review.ts";

const option = { type: "string" } as const;
const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  out: option, sample: option, score: option, first: option, second: option,
} });
const sources = positionals.map(p => resolve(p));

if (values.score || values.first || values.second) {
  if (!values.score || !values.first || !values.second || sources.length || values.out || values.sample)
    throw Error("Usage: pnpm eval:texts --score KEY.json --first VOTES1 --second VOTES2");
  const key: unknown = JSON.parse(await readFile(values.score, "utf8"));
  console.log(JSON.stringify(textVotes(key, values.first, values.second), null, 2));
} else {
  const sample = Number(values.sample ?? "18");
  if (!values.out || !sources.length || new Set(sources.map(s => basename(s))).size !== sources.length
      || !Number.isSafeInteger(sample) || sample < 0)
    throw Error("Usage: pnpm eval:texts RUN [RUN ...] --out NEW_DIRECTORY [--sample N]");
  const rows: TextClip[] = [], pool: TextClip[] = [];
  let seen = 0, linked = 0;
  for (const source of sources) {
    const { trace } = await readBehaviorRun(source);
    const audit = auditBehavior(trace);
    const clips = textClips(trace, audit, basename(source), n => randomInt(n));
    seen += audit.review.textRevisits.seen;
    linked += audit.review.textRevisits.linked;
    rows.push(...clips.matched);
    pool.push(...clips.other);
  }
  const shuffle = (items: TextClip[]) => {
    for (let i = 1; i < items.length; i++) {
      const j = randomInt(i + 1), current = items[i], previous = items[j];
      if (current && previous) { items[i] = previous; items[j] = current; }
    }
  };
  shuffle(pool);
  const matched = rows.length;
  rows.push(...pool.slice(0, sample));
  shuffle(rows);
  console.log(JSON.stringify({ runs: sources.length, seen, linked, matched, sampled: rows.length - matched, total: rows.length }));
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
