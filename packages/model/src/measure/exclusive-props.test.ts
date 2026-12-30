import { expect, it } from "vitest";
import { activityEvidence, bodyRecorder, buildBehaviorTrace } from "./index.ts";
import { TRACE_METRICS } from "./behavior-invariants.ts";

function run(offset: number, prop: string, place = "flat", ends = true, other = prop) {
  const groups = [
    { agent: "a", t: 0, place: "flat", prop },
    { agent: "b", t: offset, place, prop: other },
  ];
  const worldEvents = groups.flatMap(r => {
    const details = { agent: r.agent, place: r.place, room: "kitchen", prop: r.prop, action: "use", taskId: r.agent, durationSec: 30 };
    return [
      { ...details, kind: "used", tick: r.t },
      ...ends ? [{ ...details, tick: r.t + 30, kind: "task_end", status: "completed" }] : [],
    ];
  }).sort((a, b) => a.tick - b.tick);
  const durationSec = ends ? 65 : 20;
  const body = bodyRecorder();
  for (let tick = 0; tick < durationSec; tick++) {
    body.ingest({ tick, agents: groups.map(r => ({
      id: r.agent, place: r.place, room: "kitchen", ...(tick >= r.t && tick < r.t + 30 && { taskId: r.agent, activity: "use " + r.prop }),
    })) });
  }
  return buildBehaviorTrace({ worldEvents, durationSec, simSecondsPerTick: 1, body: body.record });
}

it.each(["kettle", "stove", "shower", "sewing table", "cello case"])(
  "rejects overlapping use of a single %s despite correct body charts on both actors", prop => {
    const trace = run(1, prop);
    const audit = activityEvidence(trace);
    expect(audit.records.map(r => r.depictedSec)).toEqual([30, 30]);
    expect(audit.errors).toMatchObject([{ agent: "b", issue: "overlapping use of exclusive " + prop }]);
    expect(TRACE_METRICS["task-integrity"](trace)).toMatchObject({ ok: false, violations: 1 });
    expect(activityEvidence(run(0, prop, "flat", false)).errors).toHaveLength(1);
    expect(activityEvidence(run(30, prop)).errors).toEqual([]);
    expect(activityEvidence(run(0, prop, "upstairs")).errors).toEqual([]);
  });

it("does not conflate different equipment or penalize people sharing the table", () => {
  expect(activityEvidence(run(0, "table")).errors).toEqual([]);
  expect(activityEvidence(run(0, "stove", "flat", true, "kettle")).errors).toEqual([]);
});
