// Produce version-blind observer files. Keep the mapping outside the directory given to judges.
import { randomInt } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { decisionInputScreenplay, renderScreenplay } from "@noopolis/model";
import { blindFiles, individualFiles, clusteredTranscript, layeredReview, followPeople, handoffProbe, spokenTranscript, withoutSpeakers } from "../server/blind-review.ts";
import { checkTemperaturePair, matchedKey, reviewerSetting } from "../server/interaction-setting.ts";
import { readPanelBallots } from "./panel-ballots.ts";
import { readBehaviorRun } from "../server/headless-eval.ts";

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  "decision-inputs": { type: "boolean" }, "first-sec": { type: "string" }, "contrast-temperature": { type: "boolean" },
  votes: { type: "string" }, "handoff-probe": { type: "boolean" }, "timing-probe": { type: "boolean" }, matched: { type: "boolean" }, counterbalance: { type: "boolean" }, "speech-only": { type: "boolean" },
  layer: { type: "string" }, individual: { type: "boolean" }, follow: { type: "string", multiple: true }, "omit-speaker": { type: "string", multiple: true }, out: { type: "string" }, scene: { type: "string" },
} });
const firstSec = values["first-sec"] === undefined ? undefined : Number(values["first-sec"]);
if (values.votes !== undefined) {
  if (!values.votes || !positionals[0] || positionals.length !== 1 || Object.keys(values).length !== 1)
    throw Error("Usage: pnpm eval:blind PANEL_DIRECTORY --votes BALLOTS.json");
  const results = await readPanelBallots(positionals[0], values.votes);
  process.stdout.write(JSON.stringify(results, null, 2) + "\n");
} else await writePanel();

async function writePanel() {
  const sources = positionals.map(p => resolve(p));
  const timing = !!values["timing-probe"], handoff = !!values["handoff-probe"];
  const probe = timing || handoff, paired = probe || !!values.counterbalance;
  const wrongCount = probe ? sources.length !== 1 : sources.length < (values.individual ? 1 : 2);
  const invalidProbe = probe && (values.matched || values.follow || values["omit-speaker"])
    || handoff && (timing || values["speech-only"]);
  const contrast = values["contrast-temperature"];
  const inputs = values["decision-inputs"];
  const incompatible = inputs && (probe || values.follow || values["speech-only"])
    || contrast && (!values.matched || sources.length !== 2) || values.individual && values.counterbalance
    || values.layer !== undefined && (!values.follow || values["speech-only"] || !values.layer)
    || values["omit-speaker"] && (values.follow || !values["speech-only"]);
  if (!values.out || wrongCount || invalidProbe || incompatible || sources.length > 26 || new Set(sources).size !== sources.length) {
    throw Error("Usage: pnpm eval:blind RUN_A [RUN_B ...] --out NEW_DIRECTORY [--scene project.json] [--first-sec N] [--decision-inputs] [--matched [--contrast-temperature]] [--follow ID ... [--layer speech|actions|listeners|hearing]] [--speech-only [--omit-speaker ID ...]] [--counterbalance | --individual]\n       One input requires --individual or a probe."
      + "\n       pnpm eval:blind RUN (--timing-probe | --handoff-probe) --out NEW_DIRECTORY [--scene project.json] [--first-sec N] [--individual]");
  }
  const out = resolve(values.out);
  for (let i = sources.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    const a = sources[i], b = sources[j];
    if (a && b) { sources[i] = b; sources[j] = a; }
  }
  const entries: { source: string; text: string }[] = [];
  const manifests: Record<string, unknown>[] = [];
  let window: string | undefined, match: string | undefined;
  for (const source of sources) {
    const { trace, run, manifest } = await readBehaviorRun(source, false, firstSec);
    if (contrast) manifests.push(manifest);
    else if (values.matched) {
      const key = matchedKey(manifest);
      if (match && match !== key) throw Error("Matched review needs the same scene, body assignments, settings, seed and model.");
      match = key;
    }
    const here = JSON.stringify([run.projectId, trace.startClock, trace.durationSec, trace.simSecondsPerTick, trace.openingAccountIds]);
    if (window && window !== here) throw Error("Compare runs of the same project, window, tick size and opening account roster.");
    window = here;
    const subset = values["omit-speaker"] && withoutSpeakers(trace, values["omit-speaker"]);
    if (subset) process.stdout.write(source + " kept " + subset.kept + "/" + subset.total + " lines of speech.\n");
    const layer = values.layer && values.follow ? layeredReview(trace, values.follow, values.layer) : null;
    if (layer) process.stdout.write(JSON.stringify({ source, spoken: layer.spoken, additional: layer.additional, actions: layer.actions }) + "\n");
    const text = inputs ? decisionInputScreenplay(trace) : layer ? layer.text : values.follow ? followPeople(trace, values.follow, !!values["speech-only"])
      : subset?.text ?? (timing || values["speech-only"] ? spokenTranscript(trace) : renderScreenplay(trace, { observableOnly: true }));
    if (!text) throw Error("No observable events in " + source);
    const facts = await reviewerSetting(values.scene, run.projectId, manifest.comparison);
    entries.push({ source, text: facts + text });
    if (probe) {
      if (handoff) {
        const change = handoffProbe(trace);
        entries.push({ source: source + " [changed receipts at " + change.clocks.join(" and ") + "]", text: facts + change.text });
      } else entries.push({ source: source + " [clustered speech starts]", text: facts + clusteredTranscript(trace) });
      if (randomInt(2)) entries.reverse();
    }
  }
  if (contrast) checkTemperaturePair(manifests);
  const files = values.individual ? individualFiles(entries, randomInt) : blindFiles(entries, paired);
  const key = Object.fromEntries(files.map(f => [f.name, f.source]));
  await mkdir(out, { mode: 0o700 });
  await writeFile(out + ".key.json", JSON.stringify(key, null, 2) + "\n", { flag: "wx", mode: 0o600 });
  if (values.individual) {
    for (const file of files) await mkdir(dirname(join(out, file.name)), { mode: 0o700 });
  } else if (paired) for (const dir of ["first", "second"]) await mkdir(join(out, dir), { mode: 0o700 });
  for (const file of files) await writeFile(join(out, file.name), file.text + "\n", { flag: "wx", mode: 0o600 });
  process.stdout.write(`${files.length} observer files in ${out}. Keep the adjacent .key.json private until review is complete.\n`);
}
