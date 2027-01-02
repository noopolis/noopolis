import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";

const meal = { kind: "used", tick: 0, agent: "child", place: "flat", action: "eat", thing: "table", taskId: "meal", durationSec: 120 };
const done = { ...meal, kind: "task_end", tick: 120, status: "completed" };
const phrase = { kind: "say", agent: "parent", to: "child", tick: 5, text: "Okay. After breakfast." };
const cue = { kind: "wake", agent: "child", tick: 120, text: "Finished: eat at the table." };
const reply = { ...phrase, agent: "child", to: "parent", tick: 121, text: "Now can we draw?" };
const trace = (...worldEvents: Record<string, unknown>[]) => buildBehaviorTrace({ simSecondsPerTick: 1, durationSec: 300, worldEvents });
const rows = (...events: Record<string, unknown>[]) => auditBehavior(trace(...events)).review.afterMeals;
const child = (...events: Record<string, unknown>[]) => rows(...events)[0]?.participants.at(-1);

it("shows separate decision, words and action after the relevant meal without presuming a promise", () => {
  const events = [meal, phrase, cue, done, { ...cue, tick: 121 }, reply, { ...meal, tick: 125, action: "draw", taskId: "two", thing: "pencils" }];
  expect(rows(...events)).toMatchObject([{ phrase: "After breakfast", participants: [
    { agent: "parent", status: "no-observed-meal", prompt: null, spoken: null },
    { agent: "child", status: "completed", prompt: "00:02:01", spoken: "00:02:01", to: "parent",
      observedSec: 180, work: { at: "00:02:05", label: "draw pencils" } }] }]);
  expect(observerTimeline(trace(...events)).pairs.some(p => p.label.includes("After breakfast") && p.label.includes("draw pencils"))).toBe(true);
  expect(child(meal, phrase, done, cue)).toMatchObject({ prompt: "00:02:00", spoken: null, work: null });
  expect(child(meal, done, { ...phrase, tick: 120 }, cue)).toMatchObject({ status: "no-observed-meal" });
});

it("keeps cutoff, uncertain boundaries, lack of a decision and interrupted servings distinct", () => {
  const stop = { ...done, status: "interrupted", tick: 10 };
  expect(child(meal, phrase, stop)).toMatchObject({ status: "interrupted", interruptions: 1, prompt: null });
  expect(child(meal, phrase, stop, { ...meal, taskId: "two", tick: 50 }, { ...done, taskId: "two", tick: 170 }))
    .toMatchObject({ status: "completed", interruptions: 1, prompt: null, finished: "00:02:50" });
  expect(child(phrase, { ...meal, tick: 180 })).toMatchObject({ status: "cutoff", observedSec: null });
  expect(child(meal, phrase, { ...done, agent: "somebody" })).toMatchObject({ status: "unverified" });
  expect(child(meal, phrase, { ...done, tick: 40 })).toMatchObject({ status: "unverified" });
  expect(child(meal, phrase, { ...meal, agent: "other", tick: 10, taskId: "x" }, { ...done, tick: 130, taskId: "x", agent: "other" }))
    .toMatchObject({ status: "unverified", finished: null });
});

it("only follows spoken meal cues and never guesses the listener", () => {
  for (const text of ["Breakfast first.", "We'll talk after we eat.", "Finish your dinner first.", "Finish eating first, then we start."])
    expect(rows({ ...phrase, to: "", text })[0]?.participants.map(p => p.agent)).toEqual(["parent"]);
  for (const text of ["When's breakfast?", "Finish your drawing first.", "Before dinner?", "Dinner.", "Afterwards.", "I ate first."])
    expect(rows({ ...phrase, text })).toEqual([]);
});
