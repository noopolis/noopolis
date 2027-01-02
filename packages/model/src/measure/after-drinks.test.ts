import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";

const flat = { place: "flat", agent: "a", room: "kitchen" };
const cup = { kind: "verb", tick: 3, ...flat, verb: "use", params: { thing: "coffee", action: "drink" }, ok: true, result: "You take a drink." };
const timed = { kind: "used", tick: 3, ...flat, prop: "cup of coffee", action: "drink", durationSec: 5, taskId: "drink" };
const desk = { ...timed, tick: 20, prop: "desk", action: "use laptop", durationSec: 120, taskId: "desk" };
const end = { ...timed, kind: "task_end", tick: 8, status: "completed" };
const wake = { ...flat, tick: 230, kind: "wake", timing: { source: "routine", delaySec: 227, lateSec: 0 } };
const setup = (...events: Record<string, unknown>[]) => buildBehaviorTrace({
  durationSec: 300, simSecondsPerTick: 1, worldEvents: [{ ...flat, tick: 0, kind: "arrive" }, ...events],
});

it("keeps the interval to the next choice comparable across immediate and visible drinks", () => {
  for (const timedDrink of [false, true]) {
    const sample = setup(...timedDrink ? [timed, cup, end] : [cup], { ...wake, agent: "b", tick: 12 }, wake,
      { ...cup, tick: 230, verb: "wait" }, { ...desk, tick: 250 }, { ...cup, tick: 250, params: { thing: "desk", action: "use laptop" } });
    expect(auditBehavior(sample).review.drinks).toMatchObject([{
      busy: false, status: timedDrink ? "completed" : "instant", nextSec: 227, delaySec: 227, source: "routine",
      nextAfterEndSec: timedDrink ? 222 : null, nextActSec: 247, nextTaskSec: 247, sameRequestSec: null,
    }]);
    expect(observerTimeline(sample).pairs.some(p => p.label.includes("next decision after 227s (routine)"))).toBe(true);
  }
});

it("retains concurrent work, same-tick choices, repeat requests, refusal and the tail", () => {
  const sample = setup({ ...desk, tick: 1 }, cup, { ...cup, verb: "say" }, { ...cup, ok: false, tick: 4 },
    { ...wake, tick: 7, timing: { source: "signal", lateSec: 0 } },
    { ...cup, tick: 7, params: { thing: "tea", action: "drink" } }, { ...cup, tick: 63 });
  expect(auditBehavior(sample).review.drinks).toMatchObject([
    { busy: true, repeatSec: 4, sameRequestSec: 60, nextSec: 4, source: "signal", nextActSec: 0, refusedWithinMinute: 1 },
    { repeatSec: 56, sameRequestSec: null }, { repeatSec: null, nextSec: null, nextActSec: null, observedSec: 237 },
  ]);
});

it("keeps an interrupted serving separate from a censored one", () => {
  const sample = setup(timed, cup, { ...end, tick: 4, status: "interrupted" },
    { ...timed, tick: 298, taskId: "again" }, { ...cup, tick: 298 });
  expect(auditBehavior(sample).review.drinks).toMatchObject([
    { elapsedSec: 1, status: "interrupted", repeatSec: null },
    { status: "unclosed", elapsedSec: null, observedSec: 2, nextSec: null },
  ]);
});

it("does not upgrade inferred success or an unidentifiable earlier task to a confirmed outcome", () => {
  const legacy = setup({ ...desk, tick: 1, taskId: "" }, cup);
  expect(auditBehavior(legacy).review.drinks[0]?.busy).toBeNull();
  for (const x of legacy.action) if (x.verb === "use") x.outcomeSource = "inferred";
  expect(auditBehavior(legacy).review.drinks).toEqual([]);
});
