// Rebuild the public timeline from sealed raw recordings every time. No model access or external assets.
import { readFile, writeFile } from "node:fs/promises";
import { basename } from "node:path";
import { parseArgs } from "node:util";
import { evaluateBehaviorPack, observerTimeline, parseBehaviorPack } from "@noopolis/model";
import { reviewerContext } from "../server/interaction-setting.ts";
import { readBehaviorRun } from "../server/headless-eval.ts";
import { timelineHtml, type TimelineRun } from "./timeline-page.ts";

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  out: { type: "string" }, scene: { type: "string" }, summary: { type: "boolean" },
} });
if (!positionals.length || !(values.out || values.summary)) {
  throw Error("Usage: pnpm eval:timeline RUN [RUN ...] [--out FILE.html] [--summary] [--scene project.json]");
}
const pack = parseBehaviorPack(await readFile(new URL("../../registry/evals/cognitive-realism.eval.yaml", import.meta.url), "utf8"));
const runs: TimelineRun[] = [];
for (const path of positionals) {
  const { trace, manifest, run: recording } = await readBehaviorRun(path);
  const { coverage, failedGates, missingEvidence, passed, packId } = evaluateBehaviorPack(pack, trace);
  const { households } = await reviewerContext(values.scene, recording.projectId, manifest.comparison);
  const { summary, cast, minutes, pairs } = observerTimeline({ ...trace, households });
  const run = { name: basename(path), summary, cast, minutes, pairs, coverage, failedGates, missingEvidence, passed, packId };
  if (values.out) runs.push(run);
  if (values.summary) {
    const { itemHistory, openingTools, ...totals } = summary;
    const last = Object.fromEntries(["purchased", "deposited", "received", "unpacked", "drunk"].map(status =>
      [status, itemHistory.filter(row => row.last === status).reduce((n, row) => n + row.count, 0)]));
    process.stdout.write(JSON.stringify({ name: run.name, integrity: recording.integrity, project: manifest.projectId, seed: manifest.seed, packId,
      passed, coverage, failedGates, missingEvidence, ...totals, openingToolCount: openingTools?.length ?? null, last }) + "\n");
  }
}
if (values.out) await writeFile(values.out, timelineHtml(runs), { mode: 0o600 });
