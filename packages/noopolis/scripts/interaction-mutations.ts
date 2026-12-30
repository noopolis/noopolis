// Repeatable negative controls on a recorded simulation. The original run stays read-only.
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { addressedDelivery, evaluateBehaviorPack, parseBehaviorPack, type BehaviorTrace } from "@noopolis/model";
import { readBehaviorRun } from "../server/headless-eval.ts";

const pack = parseBehaviorPack(await readFile(new URL("../../registry/evals/cognitive-realism.eval.yaml", import.meta.url), "utf8"));
type Edit = { name: string; gate: string; change: (t: BehaviorTrace) => boolean };
const edits: Edit[] = [
  ...[true, false].map((question): Edit => ({
    name: "drop " + (question ? "question" : "statement"), gate: "prompt-delivery",
    change(t) {
      const d = addressedDelivery(t).find(row => row.status === "presented" && row.question === question);
      if (!d) return false;
      for (const w of t.sense) if (w.agent === d.to && w.heardLines) w.heardLines = w.heardLines.filter(id => id !== d.line);
      return true;
    },
  })),
  { name: "read ahead", gate: "body-consistency", change(t) {
    const d = addressedDelivery(t).find(row => row.status === "presented" && row.presentedAfterSec !== null);
    const line = d && t.speech.find(s => s.line === d.line);
    if (!line || !d || d.presentedAfterSec === null) return false;
    line.estimatedSpeechSec = d.presentedAfterSec + 1;
    return true;
  } },
  { name: "invent successful action", gate: "complete-turn", change(t) {
    const d = t.mind.find(m => m.kind === "decision" && m.outcome === "wait");
    if (!d) return false;
    d.outcome = "acted";
    return true;
  } },
  { name: "lose decision", gate: "complete-turn", change(t) {
    const d = t.mind.find(m => m.kind === "decision");
    if (!d) return false;
    t.mind = t.mind.filter(m => m !== d);
    return true;
  } },
  { name: "erase a task ending", gate: "task-boundaries", change(t) {
    const done = t.tasks?.find(e => e.kind === "completed" && e.t < (t.startSec ?? 0) + t.durationSec);
    if (!done || !t.tasks) return false;
    t.tasks = t.tasks.filter(e => e !== done);
    return true;
  } },
  { name: "sleep through task", gate: "task-boundaries", change(t) {
    const body = t.body?.spans.find(s => s.taskId && !s.sleeping);
    if (!body) return false;
    body.sleeping = true;
    return true;
  } },
  { name: "stay home after arrival", gate: "body-consistency", change(t) {
    const arrival = t.state.find(e => e.kind === "arrive" && t.state.some(p => p.agent === e.agent && p.kind === "go" && p.t < e.t)
      && !t.state.some(p => p.agent === e.agent && p.t === e.t && (p.seq ?? 0) > (e.seq ?? 0) && p.kind === "spot"));
    if (!arrival) return false;
    const tick = (arrival.t - (t.startSec ?? 0)) / (t.simSecondsPerTick ?? 1);
    const body = t.body?.spans.find(s => s.agent === arrival.agent && s.begin <= tick && s.end > tick);
    if (!body) return false;
    body.place = "other-building";
    return true;
  } },
  { name: "ignore a changed destination", gate: "body-consistency", change(t) {
    const go = t.state.find((e, i) => {
      if (e.kind !== "go" || !e.place) return false;
      const next = t.state.slice(i + 1).find(p => p.agent === e.agent && (p.kind === "go" || p.kind === "arrive"));
      return next?.kind === "arrive" && next.place === e.place;
    });
    if (!go) return false;
    go.place = "another destination";
    return true;
  } },
  { name: "lose checkout payment", gate: "checkout", change(t) {
    const payment = t.action.find(a => a.verb === "bank" && /^pay basket\b/i.test(a.result));
    if (!payment) return false;
    payment.amount = 0;
    return true;
  } },
  { name: "change received object", gate: "physical-transfer", change(t) {
    const take = t.transfers?.find(e => e.kind === "take" && e.transferId);
    if (!take) return false;
    take.item = "different object";
    return true;
  } },
];
const paths = process.argv.slice(2);
if (!paths.length) throw Error("Usage: pnpm eval:mutations RUN [RUN ...]");
let tried = 0, caught = 0;
for (const path of paths) {
  const { trace } = await readBehaviorRun(path);
  const original = evaluateBehaviorPack(pack, trace);
  const outcomes = edits.map(({ name, gate, change }) => {
    const result = original.results.find(r => r.id === gate);
    if (result?.status !== "pass") return { name, gate, status: "no clean comparison" };
    const copy = structuredClone(trace);
    if (!change(copy)) return { name, gate, status: "no opportunity" };
    tried++;
    const report = evaluateBehaviorPack(pack, copy);
    const detected = !report.passed && report.failedGates.includes(gate);
    if (detected) caught++;
    return { name, gate, status: detected ? "detected" : "missed" };
  });
  process.stdout.write(JSON.stringify({ run: basename(path), clean: original.passed, missing: original.missingEvidence, outcomes }) + "\n");
}
process.stdout.write(JSON.stringify({ tried, caught }) + "\n");
if (!tried || caught !== tried) process.exitCode = 1;
