import { expect, it } from "vitest";
import { buildBehaviorTrace } from "./behavior-trace.ts";
import { activityEvidence } from "./activity-evidence.ts";
import { taskDurations } from "./task-durations.ts";
import type { TaskEvent } from "./behavior-types.ts";

const row = (agent: string, t: number, durationSec: number, more: Partial<TaskEvent> = {}): TaskEvent =>
  ({ agent, place: "flat", room: "kitchen", clock: "", label: "eat table", t, seq: t, taskId: agent, kind: "start", durationSec, timing: "default", ...more });
const measure = (...tasks: TaskEvent[]) => {
  const trace = buildBehaviorTrace({ durationSec: 900, simSecondsPerTick: 1, worldEvents: [] });
  trace.tasks = tasks;
  return taskDurations(activityEvidence(trace));
};

it("exposes repeated budgets while separating work underway, explicit durations, interruptions and continuations", () => {
  const legacy = row("f", 899, 180);
  delete legacy.timing;
  const [meal] = measure(row("a", 0, 180), row("b", 0, 180), row("c", 0, 180), row("d", 0, 600, { timing: "choice" }),
    row("b", 15, 180, { kind: "interrupted" }), row("b", 45, 165, { taskId: "more", timing: "remaining", resumedFrom: "b" }),
    row("a", 180, 180, { kind: "completed" }), row("c", 180, 180, { kind: "completed" }),
    row("b", 210, 165, { taskId: "more", kind: "completed" }), row("d", 600, 600, { kind: "completed" }),
    row("e", 800, 200), legacy);
  expect(meal).toMatchObject({ people: 6, starts: 7, default: { n: 4, distinct: 2, commonSec: 180, commonCount: 3 },
    choice: { n: 1, p50: 600 }, remaining: { n: 1, p50: 165 }, unspecified: { n: 1 },
    completed: { n: 4, p25: 165, p50: 180, p75: 180, p90: 600 }, interrupted: { n: 1, p50: 15 },
    completedActive: { n: 4, p25: 180, commonCount: 3, p90: 600 }, fullyDepicted: 0, censored: 2, excluded: 0 });
});

it("does not convert an invalid completion, a missing end or an incomplete meal into a duration", () => {
  const [meal] = measure(row("a", 0, 180), row("a", 15, 180, { kind: "completed" }), row("b", 0, 60), row("c", 800, 600));
  expect(meal).toMatchObject({ starts: 3, default: { n: 1 }, completed: { n: 0, p50: null, commonSec: null }, censored: 1, excluded: 2 });
  expect(measure()).toEqual([]);
});
