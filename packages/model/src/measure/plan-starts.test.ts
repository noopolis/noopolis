import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";
import { planCoverage, planWording } from "./plan-starts.ts";

const say = { kind: "say", tick: 50, agent: "ann", place: "flat", text: "Okay, I’ll start boiling some water right away." };
const work = { kind: "used", tick: 55, agent: "ann", place: "flat", room: "study", action: "read", thing: "book", taskId: "a", durationSec: 180 };
const boil = { ...work, room: "kitchen", thing: "kettle", action: "boil water", taskId: "b", tick: 246, durationSec: 90 };
const trace = (...worldEvents: Record<string, unknown>[]) => buildBehaviorTrace({ worldEvents, durationSec: 400, simSecondsPerTick: 1 });
const observe = (...events: Record<string, unknown>[]) => auditBehavior(trace(...events)).review.planStarts[0];

it("shows competing work and a later start without giving someone else credit for a promise", () => {
  const events = [say, { kind: "wake", agent: "ann", tick: 54 }, work, { ...boil, tick: 80, agent: "bea", taskId: "c" }, boil];
  expect(observe(...events)).toMatchObject({ when: "immediate", activity: "boil water", nextWakeSec: 4, first: { matches: false, afterSec: 5 },
    related: { matches: true, afterSec: 196 }, other: { agent: "bea", afterSec: 30 } });
  expect(observe(say, { ...boil, agent: "bea", place: "elsewhere" })).toMatchObject({ other: null, related: null, first: null });
  expect(observerTimeline(trace(...events)).pairs.some(r => r.label.includes("next task read book after 5s"))).toBe(true);
});

it("keeps unmapped work, deferral and a cut-off observation distinct", () => {
  expect(observe({ ...say, text: "I'll start mixing some dough right away!" }, work)).toMatchObject({
    when: "immediate", activity: null, first: { matches: null }, related: null });
  expect(observe({ ...say, text: "After breakfast, I'll make tea." }, { ...work, tick: 351 })).toMatchObject({ when: "deferred", activity: "make tea", first: null });
  expect(planWording("When? I’ll make tea right now.")?.when).toBe("immediate");
  for (const s of ["I'll use that for now.", "I'll go for milk, I know which one now.", "I'll go now that you asked."])
    expect(planWording(s)?.when).toBe("unspecified");
  expect(observe({ ...say, tick: 397 }, { ...boil, tick: 400 })).toMatchObject({ observedAfterSec: 3, first: null, nextWakeSec: null });
  expect(observe(work, { ...say, tick: 55 }, { ...boil, tick: 55 })).toMatchObject({ current: { matches: false }, first: { afterSec: 0, matches: true } });
  expect(observe(work, { ...work, kind: "task_end", status: "interrupted", tick: 59 }, { ...say, tick: 60 })?.current).toBeNull();
  for (const s of ["I'll be ready.", "He said I'll make tea.", "I'll never boil water.", "I'll make tea?", "Can I help?"]) expect(planWording(s)).toBeUndefined();
});

it("requires the last eligible tick to have been recorded", () => {
  const plan = { ...say, tick: 300 }, last = { ...boil, tick: 600 };
  const inspect = (durationSec: number, start = false) => observerTimeline(buildBehaviorTrace({ durationSec, simSecondsPerTick: 1,
    worldEvents: [{ kind: "wake", agent: "ann", tick: 0 }, plan, ...(start ? [last] : [])] })).summary.continuity.plans;
  expect(inspect(600)).toMatchObject({ immediateNextTask: 0, immediateCutShort: 1 });
  expect(inspect(601)).toMatchObject({ immediateNextTask: 0, immediateCutShort: 0 });
  expect(inspect(601, true)).toMatchObject({ immediateNextTask: 1, immediateCutShort: 0 });
});

it("checks starts and outcomes separately and shows a quiet cut-off", () => {
  const window = { ...say, text: "I'm going to take a quick look out the window," };
  const look = { ...work, room: "living room", thing: "window", action: "look outside", durationSec: 30 };
  const finish = { ...look, tick: 85, kind: "task_end", status: "completed" };
  const interrupted = { ...finish, tick: 62, status: "interrupted" };
  expect(observe(window, look, finish)).toMatchObject({ activity: "look outside", starts: 1, completions: 1, interruptions: 0, unresolved: 0 });
  expect(observe(window, look, interrupted, { ...look, tick: 69, taskId: "x" }, { ...finish, tick: 99, taskId: "x" }))
    .toMatchObject({ starts: 2, completions: 1, interruptions: 1, unresolved: 0 });
  for (const changes of [{ agent: "bea" }, { taskId: "" }, { tick: 351 }, { tick: 52 }])
    expect(observe(window, look, { ...finish, ...changes })).toMatchObject({ starts: 1, completions: 0, unresolved: 1 });
  expect(observe(window, look, interrupted, finish)).toMatchObject({ starts: 1, completions: 0, unresolved: 1 });
  for (const words of ["I'll open the window.", "I'll look outside the box.", "I'll look out for you."])
    expect(planWording(words)?.activity).toBeNull();
  const t = observerTimeline(trace({ ...window, tick: 390 }));
  expect(t.pairs.some(p => p.label.includes("look outside") && p.label.includes("cut short"))).toBe(true);
  expect(t.summary.continuity.plans).toMatchObject({ mapped: 1, started: 0, completed: 0, cutShortWithoutStart: 1 });
});

it("keeps possible futures, known work and a sensitivity check for casual speech separate", () => {
  const lines = ["I’ll make tea now. I will wash my hands.", "I'm gonna make coffee.", "I am gonna be late.",
    "He said I will boil water.", "I'll open it later.", "I'm going to wash my hands?", "Here."];
  expect(planCoverage(lines.map(text => ({ text })))).toEqual({ segments: 7, futureForm: 6, informalForm: 2,
    possible: 2, mapped: 1, immediate: 1, deferred: 1, extraIfInformal: 1, extraMappedIfInformal: 1 });
  const split = ["I'm going to", "make tea."];
  expect(planCoverage(split.map(text => ({ text }))).possible).toBe(0);
  expect(planCoverage([{ text: split.join(" ") }]).mapped).toBe(1);
  const review = auditBehavior(trace(say, { ...say, kind: "phone", tick: 55 })).review;
  expect(review.planCoverage).toMatchObject({ segments: 1, possible: 1, mapped: 1 });
});
