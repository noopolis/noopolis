// Only the blinded sheets go to readers. Keep keys and source traces local.
import { createHash, randomInt } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { readBehaviorRun } from "../server/headless-eval.ts";
import { audienceOptions, audienceSheets, scoreAudience } from "./audience-review.ts";

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  "lookback-sec": { type: "string" }, out: { type: "string" }, score: { type: "string" }, first: { type: "string" }, second: { type: "string" },
} });
if (values.score || values.first || values.second) {
  if (values["lookback-sec"] !== undefined || values.out || positionals.length || !values.score || !values.first || !values.second)
    throw Error("Usage: pnpm eval:audience --score KEY.json --first VOTES1 --second VOTES2");
  const key: unknown = JSON.parse(await readFile(values.score, "utf8"));
  console.log(JSON.stringify(scoreAudience(key, values.first, values.second)));
} else {
  const sources = positionals.map(p => resolve(p));
  if (!values.out || sources.length < 2 || new Set(sources.map(s => basename(s))).size !== sources.length)
    throw Error("Usage: pnpm eval:audience RUN RUN [RUN ...] --out NEW_DIRECTORY [--lookback-sec 15]");
  const pool = [], seen = new Set<string>();
  for (const source of sources) {
    const { trace, run, manifest } = await readBehaviorRun(source);
    const m = manifest.model;
    if (run.integrity !== "checked" || !m || typeof m !== "object" || !("model" in m)
        || typeof m.model !== "string" || !m.model) throw Error("A verified recording with model identity is required");
    const signature = createHash("sha256").update(JSON.stringify(trace.speech)).digest("hex");
    if (trace.speech.length && seen.has(signature)) throw Error("Repeated speech recording");
    seen.add(signature);
    pool.push(...audienceOptions(trace, basename(source), m.model, Number(values["lookback-sec"] ?? 15)));
  }
  const { key, sheet } = audienceSheets(pool, n => randomInt(n));
  console.log(JSON.stringify({ eligible: pool.length, cases: key.length }));
  if (key.length) {
    const dir = resolve(values.out);
    await mkdir(dir, { mode: 0o700 });
    await writeFile(dir + ".key.json", JSON.stringify(key, null, 2) + "\n", { flag: "wx", mode: 0o600 });
    for (const hearing of [false, true]) for (const second of [false, true]) {
      const file = (hearing ? "hearing" : "local") + (second ? "-second.txt" : "-first.txt");
      await writeFile(join(dir, file), sheet(second, hearing), { flag: "wx", mode: 0o600 });
    }
  }
}
