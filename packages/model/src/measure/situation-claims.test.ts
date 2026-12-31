import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";
import { headingHome, mealClaim } from "./situation-claims.ts";

const cook = { tick: 5, kind: "used", agent: "j", place: "flat", action: "cook", thing: "stove", taskId: "st", durationSec: 180 };
const wake = { tick: 17, kind: "wake", agent: "a", text: "Someone is using the stove.", visibleTasks: ["st"] };
const say = { tick: 17, kind: "say", agent: "a", place: "flat", text: "Jo, breakfast is ready," };
const finish = { ...cook, tick: 185, kind: "task_end", status: "completed" };
const stock = { tick: 185, kind: "pantry", homeId: "flat", taskId: "st", agent: "j", item: "eggs", remaining: 1 };
const credit = { ...stock, action: "pantry-prepared" };
const debit = { ...stock, action: "pantry-consumed" };
const trace = (...worldEvents: Record<string, unknown>[]) => buildBehaviorTrace({ worldEvents, simSecondsPerTick: 1, durationSec: 1000 });

it("separates visible cooking from earlier servings, future food, another kitchen and other people's prompts", () => {
  const events = trace({ ...cook, agent: "k", place: "other", taskId: "outside" }, cook, wake, say, finish, debit, credit,
    { ...finish, agent: "k", place: "other", taskId: "outside" });
  expect(auditBehavior(events).portions.readiness).toMatchObject([{ meal: "breakfast", prepared: null, completed: false,
    attempts: [{ agent: "j", elapsedSec: 12, status: "underway", visibleAtDecision: true }] }]);
  expect(observerTimeline(events).pairs.some(p => p.label.includes("underway 12s (shown in prompt)"))).toBe(true);
  for (const cue of [{ ...wake, agent: "j" }, { ...wake, tick: 16 }]) {
    const interrupted = { ...finish, tick: 19, status: "interrupted" };
    expect(auditBehavior(trace(cook, cue, say, interrupted, { ...say, tick: 20 })).portions.readiness)
      .toMatchObject([{ attempts: [{ visibleAtDecision: null }] }, { attempts: [{ status: "interrupted" }] }]);
  }
});

it("distinguishes a serving made by another person, a reservation, and a later credit within the same second", () => {
  const line = { ...say, tick: 185 };
  const eat = { ...cook, tick: 186, taskId: "plate", action: "eat", thing: "table", ingredient: "prepared" };
  const t = trace(cook, finish, debit, line, credit, line, eat, { ...say, tick: 187 });
  expect(auditBehavior(t).portions.readiness).toMatchObject([
    { completed: true, prepared: null }, { completed: true, unclaimedUpperBound: 1 }, { prepared: 1, unclaimedUpperBound: 0 },
  ]);
});

it("skips offers, questions and predictions", () => {
  expect(mealClaim("Lunch’s ready.")).toBe("lunch");
  for (const text of ["Dinner is ready? Really?", "Once I get home, breakfast is ready.", "Is breakfast ready?", "Dinner is ready?", "If dinner is ready.", "Lunch is ready in a minute.",
    "Supper is almost ready.", "Dinner will be ready.", "She said lunch is ready.", "Are you ready for dinner?"])
    expect(mealClaim(text), text).toBeUndefined();
});

it("requires a household match for going home and preserves an unknown place of residence", () => {
  const line = { ...say, text: "I’m going home. I need some milk." };
  const t = trace(line, { ...line, agent: "visitor" }, { ...line, agent: "b", text: "Okay, I'm heading home now." },
    ...["I'm going home later.", "If not, I'm heading home.", "I'm going home?", "I left home.", "I'll be home."].map(text => ({ ...line, text })));
  const households = [{ home: "flat", members: ["a"], children: [] }, { home: "other", members: ["b"], children: [] }];
  expect(headingHome({ ...t, households }).map(r => r.atHome)).toEqual([true, null, false]);
  expect(headingHome(t).every(r => r.atHome === null)).toBe(true);
  expect(observerTimeline({ ...t, households }).pairs.some(p => p.label.includes("already at registered home"))).toBe(true);
});
