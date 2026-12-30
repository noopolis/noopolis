import { describe, expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace } from "./index.ts";

const at = (tick: number, kind: string, fields: Record<string, unknown> = {}) =>
  ({ tick, kind, agent: "a", place: "flat", room: "kitchen", ...fields });
const fail = (tick: number, item: string, options: Record<string, unknown> = {}) =>
  at(tick, "verb", { verb: "take", ok: false, params: { item }, result: "Not here", ...options });
const inspect = (...rows: Record<string, unknown>[]) => auditBehavior(buildBehaviorTrace({
  worldEvents: [at(0, "arrive"), ...rows], durationSec: 2600, simSecondsPerTick: 1,
})).review;

describe("public speech after physical refusals", () => {
  const wake = at(2, "wake", { beat: 1, text: "DO_NOT_PUBLISH" });
  const done = at(2, "decided", { beat: 1, outcome: "acted" });
  const failed = fail(2, "book", { verb: "hand", params: { item: "book", to: "desk" } });
  const spoken = at(2, "say", { text: "It's on the desk." });
  it("links a possible contradiction or a sensible explanation to the recorded turn without assigning intent", () => {
    const a = inspect(wake, failed, spoken, done).speechAfterRefusal;
    expect(a).toMatchObject([{ repeatsTarget: true, repeatsItem: false, verb: "hand", item: "book", to: "desk" }]);
    expect(JSON.stringify(a)).not.toContain("DO_NOT_PUBLISH");
    expect(inspect(wake, failed, { ...spoken, text: "I can't reach the book." }, done).speechAfterRefusal)
      .toMatchObject([{ repeatsTarget: false, repeatsItem: true }]);
  });
  it("respects log order, actor, outcome, channel and turn boundaries", () => {
    for (const events of [
      [wake, spoken, failed, done], [wake, failed, done, spoken], [wake, failed, wake, spoken, done],
      [wake, failed, spoken, { ...done, beat: 2 }], [wake, { ...failed, ok: true }, spoken, done],
      [wake, failed, { ...spoken, kind: "phone" }, done], [wake, failed, { ...spoken, agent: "b" }, done],
      [wake, failed, spoken], [failed, spoken, done],
    ]) expect(inspect(...events).speechAfterRefusal).toEqual([]);
  });
});

describe("related object labels", () => {
  it("links repeated pickup attempts across people, short names, rooms and a long pause until use", () => {
    const a = inspect(fail(1, "the colored pencils"), fail(12, "Ana's colored pencils", { agent: "b" }),
      fail(1023, "pencils"), at(1054, "verb", { verb: "use", ok: true, params: { thing: "pencils", action: "draw" }, room: "living room" }),
      fail(1124, "pencils"));
    expect(a.pickupHistory).toMatchObject([{ durationSec: 1022, attempts: 3, people: ["a", "b"], next: { kind: "use", room: "living room" } }]);
    expect(a.pickupRetries).toEqual([]);
  });
  it("separates ambiguous labels, successful handling, different places and gaps over half an hour", () => {
    for (const events of [
      [fail(1, "red mug"), fail(2, "blue mug"), fail(3, "mug")],
      [fail(1, "blue mug"), at(2, "hand", { item: "mug", to: "b" }), fail(3, "mug")],
      [fail(1, "blue mug"), fail(2, "mug", { place: "shop" })],
      [fail(1, "blue mug"), fail(1802, "mug")],
    ]) expect(inspect(...events).pickupHistory).toEqual([]);
    expect(inspect(fail(1, "blue mug"), fail(5, "mug"), at(6, "take", { item: "mug" })).pickupHistory)
      .toMatchObject([{ attempts: 2, next: { kind: "take" } }]);
  });
});

describe("repeated work", () => {
  const start = (tick: number, taskId: string, durationSec = 180, action = "read") =>
    at(tick, "home-action", { taskId, durationSec, action, prop: "book" });
  const end = (tick: number, taskId: string, status = "completed", action = "read") =>
    at(tick, "task_end", { taskId, status, action, prop: "book" });

  it("separates planned duration from gaps between starts without claiming that repetition is wrong", () => {
    const run = [start(1, "one"), end(181, "one"), start(181, "two"), end(361, "two")];
    const series = (last: Record<string, unknown>) => inspect(...run, last).taskRepetition.series;
    expect(series(start(365, "three"))).toMatchObject([{ starts: 3, gaps: [0, 4], startIntervals: [180, 184], sameBudget: true }]);
    expect(series(start(365, "three", 90))).toMatchObject([{ sameBudget: false }]);
    expect(series(start(379, "three"))).toEqual([]);
    expect(series({ ...start(362, "three"), agent: "b" })).toEqual([]);
    expect(series({ ...start(362, "three"), room: "bathroom" })).toEqual([]);
    expect(series({ ...start(362, "three"), taskId: "" })).toEqual([]);
  });

  it("matches an interruption by id even when the replacement starts first in the same tick", () => {
    const interrupted = [start(10, "one"), start(90, "two", 5, "open"), end(90, "one", "interrupted"), end(95, "two", "completed", "open")];
    const again = (row: Record<string, unknown>) => inspect(...interrupted, row).taskRepetition.restarts;
    expect(again(start(95, "three"))).toMatchObject([{ spentSec: 80, breakSec: 5, firstBudgetSec: 180, nextBudgetSec: 180, priorRemainingSec: 100 }]);
    expect(again(start(95, "three", 100))).toMatchObject([{ nextBudgetSec: 100 }]);
    expect(again(start(211, "three"))).toEqual([]);
    expect(again({ ...start(95, "three"), room: "living room" })).toEqual([]);
    expect(again({ ...start(95, "three"), agent: "b" })).toEqual([]);
  });
  it("rejects invented progress, changes of room or actor, and spending the same interrupted time twice", () => {
    const pause = [start(10, "one"), end(90, "one", "interrupted")];
    const resume = { ...start(95, "two", 100), timing: "remaining", resumedFrom: "one" };
    const issues = (...events: Record<string, unknown>[]) => auditBehavior(buildBehaviorTrace({
      worldEvents: [at(0, "arrive"), ...events], durationSec: 200, simSecondsPerTick: 1,
    })).activity.errors.map(e => e.issue);
    expect(issues(...pause, resume, end(195, "two"))).toEqual([]);
    const error = "resumption inconsistent with interrupted work";
    for (const change of [{ room: "bedroom" }, { place: "other" }, { agent: "b" }, { durationSec: 180 },
      { durationSec: 10 }, { resumedFrom: "missing" }, { timing: "choice" }, { resumedFrom: "" }]) {
      expect(issues(...pause, { ...resume, ...change })).toContain(error);
    }
    expect(issues(...pause, resume, end(195, "two"), { ...resume, tick: 196, taskId: "three" })).toEqual([error]);
    expect(issues(start(0, "one", 80), end(80, "one"), resume)).toContain(error);
  });
});
