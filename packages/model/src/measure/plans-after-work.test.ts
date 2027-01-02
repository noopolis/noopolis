import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";
import { workProposal } from "./plans-after-work.ts";

const start = { kind: "used", tick: 20, agent: "a", place: "flat", room: "kitchen", thing: "fridge",
  action: "check fridge", durationSec: 20, taskId: "x" };
const end = { ...start, tick: 40, kind: "task_end", status: "completed" };
const say = { kind: "say", agent: "a", place: "flat", tick: 40, text: "Got it. Let’s check the fridge and see what we can use today." };
const wake = { kind: "wake", agent: "a", place: "flat", tick: 40, prompt: "Finished: check fridge at the fridge." };
const trace = (...worldEvents: Record<string, unknown>[]) => buildBehaviorTrace({ worldEvents, simSecondsPerTick: 1, durationSec: 400 });
const inspect = (...events: Record<string, unknown>[]) => auditBehavior(trace(...events)).review.plansAfterWork;

it("finds a suggestion at the very end of the activity only in the right event order", () => {
  const events = [start, end, wake, say];
  expect(inspect(...events).rows).toMatchObject([{ agent: "a", clock: "00:00:40", afterSec: 0,
    activity: "check fridge", form: "shared", wakes: 1 }]);
  expect(inspect(start, say, end).rows).toHaveLength(0);
  expect(observerTimeline(trace(...events)).pairs.some(p => p.label.includes("proposed check fridge after 0s"))).toBe(true);
});

it("preserves separate later suggestions and records an opportunity once per line", () => {
  const after = { ...say, tick: 340, text: "I'll check the fridge. Then I'll check the fridge." };
  const result = inspect(start, end, wake, say, { ...wake, tick: 108 }, after, { ...after, tick: 341 });
  expect(result.summary).toMatchObject({ proposals: 3, located: 3, matches: 2, completions: 1, sameTick: 1 });
  expect(result.rows[1]).toMatchObject({ form: "own", afterSec: 300, wakes: 2 });
  expect(observerTimeline(trace(start, end, wake, say)).summary.continuity.plansAfterWork.matches).toBe(1);
});

it("requires a valid completion by this speaker here and an observable line", () => {
  for (const change of [{ agent: "b" }, { place: "" }, { place: "away" }, { kind: "phone" }, { kind: "post" }, { tick: 400 }])
    expect(inspect(start, end, { ...say, ...change }).rows).toHaveLength(0);
  for (const terminal of [[], [end, end], [{ ...end, tick: 39 }], [{ ...end, agent: "b" }], [{ ...end, status: "interrupted" }],
    [{ ...end, action: "get snack" }]]) expect(inspect(start, ...terminal, say).rows).toHaveLength(0);
  expect(inspect(end, say).rows).toHaveLength(0);
  expect(inspect(start, { ...say, tick: 30 }, end).rows).toHaveLength(0);
});

it("identifies a narrow set of personal offers and joint suggestions without scoring intent", () => {
  expect(workProposal("Val called. Let me wash my hands first.")).toEqual({ activity: "wash hands", form: "own" });
  expect(workProposal("Alright, we’ll put the kettle on.")).toEqual({ activity: "boil water", form: "shared" });
  expect(workProposal("I’ll go and make some tea later.")).toEqual({ activity: "make tea", form: "own" });
  for (const text of ["I will not make tea.", "He said I'll check the fridge.", "Let's see.", "We’ll make tea?",
    "Can you check the fridge?", "I already checked the fridge.", "I’ll check the fridge magnet."])
    expect(workProposal(text)).toBeUndefined();
});

it("records a trip and a fresh start without treating a short clip as a failure", () => {
  const trip = { ...wake, tick: 90, place: "shop" };
  const again = { ...say, tick: 150 }, task = { ...start, taskId: "y", tick: 210 };
  const done = { ...end, taskId: "y", tick: 230 };
  expect(inspect(start, end, trip, again, task, done).rows[0]).toMatchObject({
    elsewhere: true, anotherStartSec: 60, cutShort: false });
  expect(inspect(start, end, again, { ...task, tick: 211 }, { ...done, tick: 231 }).rows[0]).toMatchObject({
    elsewhere: false, anotherStartSec: null, cutShort: false });
  expect(inspect(start, end, { ...say, tick: 340 }).rows[0]?.cutShort).toBe(true);
});

it("checks the boundary for each mapped kind of work in a fresh and a joint proposal", () => {
  const wording = [
    ["wash hands", "sink", "wash my hands"], ["wipe groceries", "table", "wipe the bags"],
    ["unpack groceries", "table", "unpack the groceries"], ["cut cardboard", "table", "cut the cardboard"],
    ["make coffee", "kettle", "brew coffee"], ["make mate", "kettle", "prepare mate"],
    ["make tea", "kettle", "make another tea"], ["boil water", "kettle", "turn the kettle on"],
    ["check fridge", "fridge", "check the fridge"], ["write list", "table", "write a shopping list"],
  ] as const;
  for (const [action, thing, words] of wording) {
    const job = { ...start, action, thing }, done = { ...end, action, thing };
    const lines = ["I'll ", "Let's "].flatMap(form => [0, 1, 299, 300, 301].map(n =>
      ({ ...say, text: form + words + ".", tick: end.tick + n }))).sort((a, b) => a.tick - b.tick);
    const found = inspect(job, done, ...lines);
    expect(found.summary).toMatchObject({ proposals: 10, matches: 8, completions: 1, sameTick: 2, shared: 4 });
    expect(found.rows.map(r => r.afterSec)).toEqual([0, 0, 1, 1, 299, 299, 300, 300]);
    expect(inspect(job, { ...done, status: "interrupted" }, ...lines).rows).toHaveLength(0);
  }
});
