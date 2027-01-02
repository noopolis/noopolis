import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";

const one = { tick: 0, kind: "used", agent: "a", taskId: "t", thing: "sink", action: "brush teeth", room: "bathroom", place: "home", durationSec: 90 };
const done = { ...one, tick: 90, kind: "task_end", status: "completed" };
const two = { ...one, tick: 1290, taskId: "q" };
const build = (...worldEvents: Record<string, unknown>[]) => buildBehaviorTrace({ worldEvents, durationSec: 1400, simSecondsPerTick: 1 });
const review = (...worldEvents: Record<string, unknown>[]) => auditBehavior(build(...worldEvents)).review.taskRepetition.routines;

it("keeps a second start distinct from completion, across rooms, with cues and intervening intake", () => {
  const snack = { tick: 450, kind: "verb", agent: "a", verb: "use", params: { action: "drink", thing: "water" }, ok: true };
  const cue = { tick: 1290, kind: "wake", agent: "a", text: "Recent actions and words. Check these against older plans. 00:01 you finished brush teeth" };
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

it("counts recorded cues up to the new decision, excluding quoted speech, other times, and unknown prompts", () => {
  const meal = { ...one, action: "eat", thing: "table", room: "kitchen" };
  const end = { ...meal, kind: "task_end", tick: 90, status: "completed" };
  const next = { ...meal, tick: 211, taskId: "second" };
  const wake = { tick: 90, kind: "wake", agent: "a", text: "New: Finished: eat at the table." };
  const reminder = "Recent actions and words. Check these against older plans. 00:01 you finished eating.";
  const cue = { ...wake, tick: 211, text: reminder };
  const wrong = { ...wake, tick: 101, text: reminder.replace("00:01", "23:22") };
  const quote = { ...wake, tick: 105, text: "Alex said: “Finished: eat at the table.”" };
  const unknown = { tick: 151, kind: "wake", agent: "a" };
  expect(review(meal, wake, end, wake, wrong, quote, unknown, cue, next, cue)[0]).toMatchObject({
    prompts: { count: 5, recorded: 4, notices: 1, reminders: 1 }, next: { completionInPrompt: true },
  });
  expect(review(meal, end, { ...wrong, tick: 211 }, next)[0]?.next?.completionInPrompt).toBe(false);
  expect(review(meal, end, { ...unknown, tick: 211 }, next)[0]?.next?.completionInPrompt).toBeNull();
});
