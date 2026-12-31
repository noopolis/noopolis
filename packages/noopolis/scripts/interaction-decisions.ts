// Separate from eval:replay. Preparing a trial is offline. Inference is
// opt-in and limited to an explicitly chosen local installation.
import { isDeepStrictEqual } from "node:util";
import { compactReminders } from "./decision-reminders.ts";
import { digestOf, readPanel } from "./decision-rating.ts";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { menuNote } from "./decision-offers.ts";
import { decisionSample } from "./decision-sample.ts";
import { decisionPanel, decisionWindows, describePeople, type DecisionPair } from "./decision-panel.ts";
import { baselineCue, changeCue, decisionMeasures, decisionReader, localDecisions, minimumSpeech, trialOrder, type Reply } from "./decision-trial.ts";
import { reconstruct, replayFlags, textFlag } from "./replay-session.ts";

const settings = {
  ...replayFlags, cue: textFlag, original: textFlag, slot: textFlag, batches: textFlag, out: textFlag,
  "compact-reminders": { type: "boolean" }, "minimum-speech": { type: "boolean" }, "local-port": textFlag, digest: textFlag, "dry-run": { type: "boolean" },
} as const;

async function trial() {
  const { values, positionals: [run, target, ...more] } = parseArgs({ allowPositionals: true, options: settings });
  const { "engine-root": engine, cue, original = baselineCue, batches = "1", slot = "H", out, "local-port": port,
    digest, "dry-run": dry, "compact-reminders": compact, "minimum-speech": minimum, ...options } = values;
  if (!run || !target || more.length || (compact && minimum)
    || (compact || minimum ? cue !== undefined || values.original !== undefined : !cue) || (slot !== "H" && slot !== "T") || (batches !== "1" && batches !== "2"))
    throw Error("Usage: pnpm eval:decisions RUN PROJECT (--cue LINE | --compact-reminders | --minimum-speech) [--slot H|T] [--batches 1|2] [original replay flags] (--dry-run | --local-port PORT --digest SHA --out NEW_DIR)");
  if (dry ? (out !== undefined || port !== undefined || digest !== undefined) : !out || !port || !digest)
    throw Error("Choose offline --dry-run or supply --local-port, --digest and --out together.");
  const { source, candidates, requests, choices, evidence } = await reconstruct(run, target, engine, options, true);
  const { worldEvents: events, step, ticks, model } = source;
  const selection = decisionSample(events, step, ticks, candidates, batches === "2" ? 2 : 1);
  if (!selection.selected) throw Error("No eligible decisions after earlier local speech.");
  const scene = (await stat(target)).isDirectory() ? join(target, "noopolis.json") : target;
  const document: unknown = JSON.parse(await readFile(scene, "utf8"));
  const context = decisionWindows(events, ticks, step, describePeople(document));
  // Prepare and validate every single comparison before the first local request.
  const plan = selection.sample.map(({ command, group, order }) => {
    const c = choices[command - 1], baseline = requests.get(command - 1);
    if (!c || !baseline) throw Error("Missing the recorded choice at command " + command);
    const trial = minimum ? minimumSpeech(baseline) : compact ? compactReminders(baseline) : { request: changeCue(baseline, original, cue ?? "") };
    const alternative = trial.request;
    const read = decisionReader(baseline);
    const recorded = read({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(c.action) } }] });
    if (recorded.status !== "ok") throw Error("The original action at command " + command + " does not meet its reconstructed schema.");
    const window = context(c);
    const sheet = [window.context, menuNote(c.menu)].filter(Boolean).join("\n");
    return { c, group, command, removed: "removed" in trial ? trial.removed : 0, fields: "fields" in trial ? trial.fields : 0, order: trialOrder(order, slot), baseline, alternative, read, recorded, prior: window.prior, context: sheet };
  });
  requests.clear();
  const design = { ...evidence, model, temperature: source.temperature ?? 0.55, slot, selection,
    scenario: digestOf(source.key), ...(minimum ? { minimumSpeech: plan.map(({ command, fields }) => ({ command, fields })) }
      : compact ? { reminders: plan.map(({ command, removed }) => ({ command, removed })) }
      : { originalCue: digestOf(original), alternativeCue: digestOf(cue ?? "") }) };
  if (dry) return { ...design, submitted: 0 };
  if (!port || !out || !digest || !/^\d+$/u.test(port)) throw Error("Invalid local trial configuration.");
  const local = localDecisions(Number(port), model, digest);
  const dir = resolve(out);
  await mkdir(dir, { mode: 0o700 });
  const save = (name: string, content: string) => writeFile(join(dir, name), content, { mode: 0o600, flag: "wx" });
  await save("design.json", JSON.stringify({ ...design, digest }, null, 2) + "\n");
  await local.verify();
  type Measure = ReturnType<typeof decisionMeasures>;
  const rows: { command: number; group: string; order: readonly string[]; original: Measure; baseline: Measure; alternative: Measure }[] = [];
  const pairs: DecisionPair[] = [];
  const unchanged: number[] = [], different: number[] = [];
  for (const { c, command, group, order, baseline, alternative, recorded, read, prior, context } of plan) {
    const results: Partial<Record<"baseline" | "alternative", Reply>> = {};
    for (const method of order) results[method] = await local.submit(method === "baseline" ? baseline : alternative, read);
    if (!results.baseline || !results.alternative) throw Error("Incomplete pair at command " + command);
    if (isDeepStrictEqual(baseline, alternative)) {
      unchanged.push(command);
      if (!isDeepStrictEqual(results.baseline, results.alternative)) different.push(command);
    }
    pairs.push({ command, group, context, baseline: results.baseline, alternative: results.alternative });
    const measure = (r: Reply) => decisionMeasures(c, step, prior, r);
    rows.push({ command, group, order, original: measure(recorded), baseline: measure(results.baseline), alternative: measure(results.alternative) });
  }
  await local.verify();
  const { key, first, second, ties, unusable, withheld } = decisionPanel(pairs);
  await save("first.txt", first);
  await save("second.txt", second);
  const mapping = JSON.stringify({ key, ties, unusable, withheld, first: digestOf(first), second: digestOf(second) }) + "\n";
  await save("key.json", mapping);
  const measurements = (mode: "original" | "baseline" | "alternative") => {
    const metrics = rows.map(r => r[mode]);
    const count = (field: keyof typeof metrics[number]) => metrics.filter(m => m[field] === true).length;
    return { exact: count("exact"), spoken: count("localSpeech"), short: count("short"), repeated: count("repeat"),
      physical: count("physical"), waits: count("wait"), future: count("future"), agreement: count("opening"),
      invalid: metrics.filter(r => r.status !== "ok").length };
  };
  const summary = { ...design, controls: { unchanged, different }, panel: digestOf(mapping), submitted: rows.length * 2, digest, comparisons: key.length, ties: ties.length,
    unusable: unusable.length, withheld: withheld.length, original: measurements("original"),
    baseline: measurements("baseline"), alternative: measurements("alternative") };
  await save("result.json", JSON.stringify({ summary, rows }, null, 2) + "\n");
  return summary;
}

try {
  if (process.argv.includes("--score")) {
    const { values } = parseArgs({ options: { score: textFlag, first: textFlag, second: textFlag } });
    if (!values.score || values.first === undefined || values.second === undefined)
      throw Error("Usage: pnpm eval:decisions --score DIR --first VOTES --second VOTES");
    process.stdout.write(JSON.stringify(await readPanel(values.score, values.first, values.second)) + "\n");
  } else process.stdout.write(JSON.stringify(await trial()) + "\n");
} catch (err) {
  process.stderr.write((err instanceof Error ? err.message : "Cannot run this comparison.") + "\n");
  process.exitCode = 1;
}
