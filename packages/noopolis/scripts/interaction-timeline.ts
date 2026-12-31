// Rebuild the public timeline from sealed raw recordings every time. No model access or external assets.
import { readFile, writeFile } from "node:fs/promises";
import { basename } from "node:path";
import { parseArgs } from "node:util";
import { evaluateBehaviorPack, observerTimeline, parseBehaviorPack, simulationTiming } from "@noopolis/model";
import { reviewerContext } from "../server/interaction-setting.ts";
import { readBehaviorRun } from "../server/headless-eval.ts";
import { timelineHtml, type TimelineRun } from "./timeline-page.ts";

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  "first-sec": { type: "string" },
  timing: { type: "boolean" }, pair: { type: "string" },
  out: { type: "string" }, scene: { type: "string" }, summary: { type: "boolean" },
} });
const firstSec = values["first-sec"] === undefined ? undefined : Number(values["first-sec"]);
const pair = values.pair?.split(",").map(id => id.trim());
function members(): [string, string] | undefined {
  if (!pair) return;
  if (!values.timing || !pair[0] || !pair[1] || pair[0] === pair[1] || pair.length !== 2)
    throw Error("Use --timing --pair FIRST,SECOND with two distinct IDs");
  return [pair[0], pair[1]];
}
const focus = members();
if (!positionals.length || !(values.out || values.summary || values.timing)) {
  throw Error("Usage: pnpm eval:timeline RUN [RUN ...] [--out FILE.html] [--summary] [--timing [--pair FIRST,SECOND]] [--scene project.json] [--first-sec N]");
}
const pack = parseBehaviorPack(await readFile(new URL("../../registry/evals/cognitive-realism.eval.yaml", import.meta.url), "utf8"));
const runs: TimelineRun[] = [];
for (const path of positionals) {
  const { trace, manifest, run: recording } = await readBehaviorRun(path, false, firstSec);
  if (values.timing) {
    const timing = simulationTiming(trace.speech, focus);
    const m = manifest.model;
    const model = m && typeof m === "object" && "model" in m && typeof m.model === "string" ? m.model : null;
    process.stdout.write(JSON.stringify({ name: basename(path), integrity: recording.integrity, seed: manifest.seed,
      model, resolution: trace.simSecondsPerTick ?? null, timing }) + "\n");
    if (!values.summary && !values.out) continue;
  }
  const { coverage, failedGates, missingEvidence, passed, packId } = evaluateBehaviorPack(pack, trace);
  const { households } = await reviewerContext(values.scene, recording.projectId, manifest.comparison);
  const { summary, cast, minutes, pairs, frames } = observerTimeline({ ...trace, households });
  const run = { name: basename(path), summary, cast, minutes, pairs, frames, coverage, failedGates, missingEvidence, passed, packId };
  if (values.out) runs.push(run);
  if (values.summary) {
    const { itemHistory, openingTools, ...totals } = summary;
    const last = Object.fromEntries(["purchased", "deposited", "received", "unpacked", "retrieved", "drunk"].map(status =>
      [status, itemHistory.filter(row => row.last === status).reduce((n, row) => n + row.count, 0)]));
    process.stdout.write(JSON.stringify({ name: run.name, integrity: recording.integrity, project: manifest.projectId, seed: manifest.seed, packId,
      passed, coverage, failedGates, missingEvidence, ...totals, openingToolCount: openingTools?.length ?? null, last }) + "\n");
  }
}
if (values.out) await writeFile(values.out, timelineHtml(runs), { mode: 0o600 });
