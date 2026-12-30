import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";

const one = { tick: 0, kind: "used", agent: "a", taskId: "t", thing: "sink", action: "brush teeth", room: "bathroom", place: "home", durationSec: 90 };
const done = { ...one, tick: 90, kind: "task_end", status: "completed" };
const two = { ...one, tick: 1290, taskId: "q" };
const build = (...worldEvents: Record<string, unknown>[]) => buildBehaviorTrace({ worldEvents, durationSec: 1400, simSecondsPerTick: 1 });
const review = (...worldEvents: Record<string, unknown>[]) => auditBehavior(build(...worldEvents)).review.taskRepetition.routines;

it("keeps a second start distinct from completion, across rooms, with cues and intervening intake", () => {
  const snack = { tick: 450, kind: "verb", agent: "a", verb: "use", params: { action: "drink", thing: "water" }, ok: true };
  const cue = { tick: 1290, kind: "wake", agent: "a", text: "You finished brush teeth at home" };
  const finish = { ...done, tick: 1380, taskId: "q" };
  const events = [one, done, snack, cue, two, finish];
  expect(review(...events)).toMatchObject([
    { observedSec: 1200, next: { afterSec: 1200, status: "completed", foodOrDrink: true, completionInPrompt: true } },
    { observedSec: 20, next: null }]);
  expect(review(one, done, { ...two, place: "elsewhere" })[0]?.next?.status).toBe("unknown");
  expect(observerTimeline(build(...events)).pairs.some(p => p.label.includes("restarted brush teeth"))).toBe(true);
});

it("excludes interruptions, unmatched completions, resumption, another person and starts beyond the window", () => {
  expect(review(one, { ...done, status: "interrupted" }, two)).toEqual([]);
  expect(review(done, two)).toEqual([]);
  for (const changes of [{ agent: "b" }, { tick: 1291 }, { action: "wash hands" }, { resumedFrom: "t" }])
    expect(review(one, done, { ...two, ...changes })[0]?.next).toBeNull();
});

it("observes another meal without treating a resumed serving as another start", () => {
  const meal = { ...one, action: "eat", thing: "table", room: "kitchen" };
  const end = { ...meal, kind: "task_end", tick: 90, status: "completed" };
  const next = { ...meal, tick: 311, taskId: "second" };
  expect(review(meal, end, next)).toMatchObject([{ activity: "eat", next: { afterSec: 221 } }]);
  expect(review(meal, end, { ...next, resumedFrom: "t" })[0]?.next).toBeNull();
});
