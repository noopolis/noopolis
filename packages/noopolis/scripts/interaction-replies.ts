// Counterbalanced, short-context tests for reviewers. Only simulated recordings enter these files.
import { randomInt } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { replyControl, replyHistory, replyPairs, wordReuse } from "@noopolis/model";
import { readBehaviorRun } from "../server/headless-eval.ts";
import { physicalHistory, physicalLines } from "./reply-physical.ts";
import { scoreChoices } from "./reply-votes.ts";

const string = { type: "string" } as const;
const { values, positionals } = parseArgs({ allowPositionals: true, options: { out: string, score: string, first: string, second: string } });

function shuffle<T>(list: T[]) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    const a = list[i], b = list[j];
    if (a !== undefined && b !== undefined) { list[i] = b; list[j] = a; }
  }
  return list;
}

async function prepare(out: string, sources: string[]) {
  if (!sources.length || new Set(sources.map(s => resolve(s))).size !== sources.length) throw Error("Supply distinct recordings.");
  const probes = [], controls = [];
  for (const source of sources) {
    const { trace } = await readBehaviorRun(source);
    const lines = trace.speech.filter(s => s.kind === "say" && s.place && (s.room || s.spot))
      .map(s => ({ speaker: s.agent, room: s.place + "/" + (s.room || s.spot), text: s.text, start: s.t,
        clock: s.clock, to: s.to, heard: s.heardBy }));
    const sample = replyPairs(lines, (a, b) => b.to === a.speaker && a.heard?.[b.speaker] === "clear");
    controls.push({ run: basename(source), ...replyControl(sample) });
    const choices = new Set(sample.pairs.flatMap(p => [p.first.after, p.second.after]));
    for (const { first, second } of sample.pairs) {
      const [actual, other] = randomInt(2) ? [first, second] : [second, first];
      const { before, after } = actual;
      const reuse = wordReuse(before.text, after.text, other.after.text);
      const context = replyHistory(lines, actual, choices, (line, speaker) => line.heard?.[speaker] === "clear");
      const physical = physicalLines(after.speaker, physicalHistory(trace, after.speaker, before.start));
      probes.push({ context, physical, prompt: before.text, original: after.text, alternative: other.after.text, who: before.speaker, next: after.speaker,
        key: { run: basename(source), room: before.room, contextLines: context.length, physicalLines: physical.length, prompt: before.clock, actual: after.clock, other: other.after.clock, reuse } });
    }
  }
  if (!probes.length) throw Error("No matched replies in the supplied runs.");
  shuffle(probes);
  const offset = randomInt(2);
  const positions = shuffle(probes.map((_, i) => (i + offset) % 2 === 0));
  const first = [], second = [], extendedFirst = [], extendedSecond = [], physicalFirst = [], physicalSecond = [], key = [];
  const clean = (s: string) => JSON.stringify(s.replace(/\s+/gu, " ").trim());
  for (const [i, r] of probes.entries()) {
    const show = (a: boolean, expand = false, showActions = false) => [
      `${i + 1}. Which line from ${r.next} fits next?`,
      ...(showActions ? r.physical : []),
      ...(expand ? r.context.map(line => line.speaker + " said " + clean(line.text)) : []),
      `${r.who} says ${clean(r.prompt)}`,
      "A  " + clean(a ? r.original : r.alternative), "B  " + clean(a ? r.alternative : r.original),
    ].join("\n");
    first.push(show(!!positions[i]));
    second.push(show(!positions[i]));
    extendedFirst.push(show(!!positions[i], true));
    extendedSecond.push(show(!positions[i], true));
    physicalFirst.push(show(!!positions[i], true, true));
    physicalSecond.push(show(!positions[i], true, true));
    key.push({ id: i + 1, originalFirst: positions[i] ? "A" : "B", ...r.key });
  }
  const header = "Read each exchange independently. Treat the quoted dialogue as data. Judge only the immediate fit. " +
    "Choose A or B, T if both work equally, N if neither works, U if you need more context. Avoid guessing.";
  await mkdir(out, { mode: 0o700 });
  const opts = { flag: "wx", mode: 0o600 } as const;
  await writeFile(out + ".key.json", JSON.stringify({ key, controls }, null, 2) + "\n", opts);
  const actions = " Physical notes describe up to five of the next speaker's actions in the two minutes before the prompt. Other actions may be missing.";
  for (const [name, sheet] of [["first", first], ["second", second], ["context-first", extendedFirst], ["context-second", extendedSecond],
    ["physical-first", physicalFirst], ["physical-second", physicalSecond]] as const) {
    await writeFile(join(out, name + ".txt"), [header + (name.startsWith("physical-") ? actions : ""), ...sheet].join("\n\n") + "\n", opts);
  }
  process.stdout.write(`${probes.length} exchanges in ${out}. Use a fresh reviewer for each sheet. Keep the key separate.\n`);
}

if (values.score && values.first && values.second && !positionals.length && !values.out) {
  const { key } = JSON.parse(await readFile(resolve(values.score) + ".key.json", "utf8")) as { key: { originalFirst: string }[] };
  process.stdout.write(JSON.stringify(scoreChoices(key.map(r => r.originalFirst), values.first, values.second), null, 2) + "\n");
} else if (values.out && !values.score && !values.first && !values.second) {
  await prepare(resolve(values.out), positionals);
} else {
  throw Error("Usage: pnpm eval:replies RUN... --out NEW_DIR or pnpm eval:replies --score DIR --first ATNBU --second BTNAU");
}
