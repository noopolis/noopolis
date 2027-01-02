import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { unzipSync } from "fflate";
import { activityEvidence, awakeIdleGaps, bodyRecorder } from "../../src/measure/activity-evidence.ts";
import { buildBehaviorTrace } from "../../src/measure/behavior-trace.ts";
import { load } from "./sources.ts";

/** Select long meal labels with nearby motion throughout. No attribution of motion to actor or task. */
function durations() {
  const archive = load("https://zenodo.org/api/records/17180309/files/new_labeled_data.zip/content", 34_000_000);
  const sha256 = createHash("sha256").update(archive).digest("hex");
  assert.equal(sha256, "c7d97c44b2c121739f318fb37a8714e100eed88b7eab9dad753113478fd36296");
  const data = unzipSync(archive, { filter: (f) => f.name === "aruba.txt" })["aruba.txt"];
  assert(data);
  const selected: number[] = [];
  let start: number | undefined,
    motion: number[] = [],
    valid = 0,
    long = 0;
  // Parse one line at a time. Treat wall times as UTC to avoid host timezone differences.
  const text = Buffer.from(data).toString("utf8");
  for (const [line] of text.matchAll(/[^\r\n]+/g)) {
    const [date, clock, sensor, state, label, bound] = line.trim().split(/\s+/);
    if (label !== "Meal_Preparation" && !(start !== undefined && sensor?.startsWith("M") && state === "ON")) continue;
    const t = Date.parse(`${date}T${clock}Z`);
    assert(Number.isFinite(t));
    if (label === "Meal_Preparation" && bound === "begin") {
      assert.equal(start, undefined);
      start = t;
      motion = [];
    }
    if (start === undefined) continue;
    if (sensor?.startsWith("M") && state === "ON") motion.push(t);
    if (label !== "Meal_Preparation" || bound !== "end") continue;
    assert(t > start);
    const seconds = (t - start) / 1000;
    valid++;
    if (seconds >= 720) {
      long++;
      const begin = start;
      const times = [begin, ...motion.filter((v) => v >= begin && v <= t).sort((a, b) => a - b), t];
      if (times.every((v, i) => v - (times[i - 1] ?? v) <= 60_000)) selected.push(Math.floor(seconds));
    }
    start = undefined;
  }
  assert.equal(start, undefined);
  assert.equal(valid, 1606);
  assert.equal(selected.length, 170);
  return { selected, sha256, long, valid };
}

type Condition = "completed" | "interrupted" | "depicted" | "declared" | "quiet" | "internal";

export function activityControl(duration: number, condition: Condition) {
  const actor = { agent: "p", place: "home-example", room: "kitchen" };
  const worldEvents: Record<string, unknown>[] = [{ ...actor, kind: "spot", spot: actor.room, tick: 0 }];
  const task = { ...actor, taskId: "1", prop: "stove", action: "cook" };
  const body = bodyRecorder();
  if (condition === "internal") {
    for (let tick = 0; tick < duration; tick += 180) {
      worldEvents.push({ ...actor, kind: "wake", tick }, { ...actor, kind: "verb", verb: "wait", tick, ok: true });
    }
  } else if (condition !== "quiet") {
    worldEvents.push({ ...task, kind: "home-action", tick: 0, durationSec: duration });
    if (condition === "completed" || condition === "interrupted") {
      worldEvents.push({
        ...task,
        kind: "task_end",
        tick: condition === "completed" ? duration : Math.floor(duration / 2),
        status: condition,
      });
    }
    if (condition === "depicted") {
      for (let tick = 0; tick < duration; tick++) {
        body.ingest({ tick, agents: [{ ...task, id: actor.agent, activity: "cook stove" }] });
      }
    }
  }
  const trace = buildBehaviorTrace({ worldEvents, simSecondsPerTick: 1, durationSec: duration, body: body.record });
  return { gap: awakeIdleGaps(trace)[0]?.seconds ?? 0, status: activityEvidence(trace).records[0]?.status ?? null };
}

export function activityChecks() {
  const { selected, ...source } = durations();
  const checks = {
    completed: (n: number) => activityControl(n, "completed").gap === 0,
    interrupted: (n: number) => activityControl(n, "interrupted").gap === Math.ceil(n / 2),
    depicted: (n: number) =>
      activityControl(n, "depicted").gap === 0 && activityControl(n, "depicted").status === "censored",
    declared: (n: number) => activityControl(n, "declared").gap === n,
    quiet: (n: number) => activityControl(n, "quiet").gap === n,
    internal: (n: number) => activityControl(n, "internal").gap === n,
  };
  const correct = Object.fromEntries(Object.entries(checks).map(([key, fn]) => [key, selected.filter(fn).length]));
  assert(Object.values(correct).every((n) => n === selected.length));
  return { ...source, selected: selected.length, correct };
}
