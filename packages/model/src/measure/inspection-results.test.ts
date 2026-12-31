import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";
import { fridgeChecks } from "./task-repetition.ts";

const at = (tick: number, kind: string, more: Record<string, unknown> = {}) =>
  ({ tick, agent: "lee", place: "flat", room: "kitchen", kind, ...more });
const trace = (...worldEvents: Record<string, unknown>[]) => buildBehaviorTrace({ worldEvents, durationSec: 600, simSecondsPerTick: 1 });
const inventory = (n: number) => "In the kitchen (available portions): milk " + n + ", prepared 1.";
const check = (tick: number, n = 2, place = "flat") => {
  const task = { taskId: "fridge" + tick, durationSec: 20, action: "check fridge", thing: "fridge", place };
  return [at(tick, "used", task), at(tick + 20, "task_end", { ...task, status: "completed" }),
    { ...at(tick + 20, "wake"), text: inventory(n) + "\nFinished: check fridge at the fridge." }] as const;
};

it("links only successive checks in one kitchen and separates a changed result from repeated counts", () => {
  const t = trace(...check(1), ...check(21), at(42, "used", { action: "draw", taskId: "e" }), ...check(55, 0),
    ...check(240, 0), ...check(270, 0, "other"));
  const fridge = fridgeChecks(t);
  expect(fridge.summary).toEqual({ completed: 5, shown: 5, repeated: 2, same: 1, changed: 1, immediateSame: 1, unknown: 0 });
  expect(fridge.rows).toMatchObject([{ gapSec: 0, result: "same", otherTask: false }, { gapSec: 14, result: "changed", otherTask: true }]);
  expect(observerTimeline(t).pairs.some(p => p.label.includes("displayed portion counts changed"))).toBe(true);
});

it("does not infer a receipt from a missing, late, quoted, duplicate or foreign record", () => {
  const [a, b, c] = check(1), [d, e, f] = check(21);
  for (const bad of [{ ...c, agent: "other" }, { ...c, text: "Alex said “" + c.text.replace("\n", " ") + "”" },
    { ...c, text: c.text + "\n" + c.text }, { ...c, text: inventory(2) }]) {
    expect(fridgeChecks(trace(a, b, bad, d, e, f)).rows).toMatchObject([{ received: false, result: "unknown" }]);
  }
  expect(fridgeChecks(trace(a, b, { ...c, text: c.text.replace("\n", "\nHere: kitchen.\n") }, d, e, f)).summary.same).toBe(1);
  expect(fridgeChecks(trace(a, b, { ...c, text: c.text.split("\n").reverse().join("\n") }, d, e, f)).summary.unknown).toBe(1);
  expect(fridgeChecks(trace(a, b, d, e, f)).summary).toMatchObject({ shown: 1, unknown: 1 });
  expect(fridgeChecks(trace(a, b, d, c, e, f)).rows).toMatchObject([{ received: false }]);
  expect(fridgeChecks(trace(a, { ...b, agent: "other" }, c, d, e, f)).rows).toEqual([]);
  expect(fridgeChecks(trace(a, b, c, d, { ...e, status: "interrupted" }, f)).rows).toEqual([]);
});

it("tracks the next spoken attempt after silence without claiming it was a retry or a reply", () => {
  const first = at(1, "say", { text: "Morning!", line: "one" }), next = { ...first, tick: 21, line: "two" };
  const heard = at(2, "heard", { line: "one", band: "gist", agent: "joe" });
  const linked = (...rows: Record<string, unknown>[]) => auditBehavior(trace(first, ...rows)).conversation.afterUnheard;
  expect(linked(next)).toMatchObject([{ gap: 20, sameWords: true, sameTarget: null, band: "unheard" }]);
  expect(linked({ ...next, text: "Morning?" }, { ...heard, tick: 22, line: "two", band: "partial", text: "Morning?" }))
    .toMatchObject([{ sameWords: false, band: "partialOnly" }]);
  expect(linked(heard, next)).toEqual([]);
  expect(linked({ ...next, tick: 182 })).toEqual([]);
  expect(linked({ ...next, agent: "joe" })).toEqual([]);
});
