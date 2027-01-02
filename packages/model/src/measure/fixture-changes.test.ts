import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";

const operation = (tick: number, action: string, agent = "a", place = "home", prop = "window", stop = "completed") => {
  const common = { agent, taskId: String(tick) + agent, room: "living room", place, prop, action, durationSec: 5 };
  return [{ ...common, tick, kind: "home-action" }, { ...common, tick: tick + (stop === "completed" ? 5 : 1), kind: "task_end", status: stop }];
};
const run = (...rows: ReturnType<typeof operation>[]) => buildBehaviorTrace({
  durationSec: 90, simSecondsPerTick: 1,
  worldEvents: [{ tick: 0, kind: "arrive", agent: "a", place: "home" }, ...rows.flat().sort((a, b) => a.tick - b.tick)] });
const changes = (...rows: ReturnType<typeof operation>[]) => auditBehavior(run(...rows)).review.fixtures.changes;

it("does not assume an initial state or treat a cancelled change and looking outside as reopening the window", () => {
  const trace = run(operation(0, "close", "a", "home", "window", "interrupted"),
    operation(1, "close"), operation(6, "look outside"), operation(12, "open", "a", "home", "window", "interrupted"),
    operation(15, "close", "b"), operation(20, "open"), operation(30, "close"));
  const report = auditBehavior(trace).review.fixtures.changes;
  expect(report.summary).toMatchObject({ starts: 6, interrupted: 2, completed: 4, comparable: 3, repeated: 1, differentActor: 1 });
  expect(report.repeated).toMatchObject([{ earlier: 6, t: 15, first: "a", agent: "b", prop: "window", action: "close" }]);
  const detail = observerTimeline(trace);
  expect(detail.summary.continuity.fixtures).toEqual(report.summary);
  expect(detail.pairs.some(p => p.label.includes("closed the window"))).toBe(true);
});

it("tracks each fixture and household separately through the end of the clip", () => {
  const r = changes(operation(0, "open"), operation(5, "open", "b", "other"), operation(11, "open", "a", "home", "cello case"),
    operation(16, "open", "a", "home", "cello case"), operation(24, "close", "c", "other"), operation(89, "open").slice(0, 1));
  expect(r.summary).toMatchObject({ starts: 6, completed: 5, unknown: 1, comparable: 2, repeated: 1, differentActor: 0 });
  expect(r.repeated).toMatchObject([{ earlier: 16, t: 16, first: "a", agent: "a", prop: "cello case" }]);
});

it("loses confidence after missing, corrupted or competing changes and recovers at the next valid completion", () => {
  const damaged = operation(10, "open");
  const bad = damaged.map(s => s.kind === "task_end" ? { ...s, action: "close" } : s);
  for (const gap of [[bad], [damaged.slice(0, 1)], [damaged, operation(12, "close", "b")]]) {
    const r = changes(operation(0, "close"), ...gap, operation(24, "close"), operation(38, "close"));
    expect(r.summary.comparable).toBe(1);
    expect(r.summary.unknown).toBe(gap.length);
    expect(r.repeated).toMatchObject([{ earlier: 29, t: 38 }]);
  }
});

it("keeps empty and interrupted evidence out of the comparison denominator", () => {
  expect(changes(operation(2, "open", "a", "home", "window", "interrupted")).summary).toMatchObject({
    starts: 1, interrupted: 1, comparable: 0, repeated: 0,
  });
  expect(changes(operation(1, "look outside")).summary.starts).toBe(0);
});
