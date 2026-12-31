import { expect, test } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline, type MeasureWorldEvent } from "./index.ts";

const e = (tick: number, kind: string, fields: MeasureWorldEvent = {}) => ({ agent: "a", tick, place: "home", room: "kitchen", kind, ...fields });
const say = (t: number, item: string) => e(t, "say", { text: "I'll grab the " + item + ".", line: "l" + t });
const snack = (tick: number, taskId: string) => e(tick, "used", { taskId, thing: "fridge", action: "get snack", ingredient: "fruit", durationSec: 45 });
const finish = (tick: number, id: string, status = "completed") => e(tick, "task_end", { taskId: id, prop: "fridge", action: "get snack", status });
const trace = (rows: MeasureWorldEvent[], durationSec = 480) => buildBehaviorTrace({ worldEvents: [e(0, "arrive"), ...rows], simSecondsPerTick: 1, durationSec });
const read = (rows: MeasureWorldEvent[], durationSec = 480) => auditBehavior(trace(rows, durationSec)).review.proposedPickups;

test("a fruit snack can explain several lines but cannot establish a pickup, purchase or second serving", () => {
  const events = [say(1, "fruit"), say(4, "snacks"), snack(12, "s"), finish(57, "s"), say(57, "fruit")];
  const r = read(events);
  expect(r.summary).toMatchObject({ named: 3, pickups: 0, payments: 0, linked: 0, relatedStarts: 1, relatedCompletions: 1,
    repeatedItems: 1, repeatedWithoutResult: 0 });
  expect(r.rows[0]?.items[0]).toMatchObject({ item: "fruit", pickup: null, again: { afterSec: 56, beforeResult: false },
    related: [{ via: "ingredient", action: "get snack", afterSec: 11, status: "completed", endAfterSec: 56 }] });
  expect(r.rows[1]?.items[0]?.related).toMatchObject([{ via: "activity", afterSec: 8, endAfterSec: 53 }]);
  expect(r.rows[2]?.items[0]?.related).toEqual([]);
  const replay = observerTimeline(trace(events));
  expect(replay.pairs.find(p => p.label.includes("named pickup · fruit") && p.label.includes("ingredient"))?.label).toContain("completed");
  expect(replay.summary.continuity.proposedPickups).toEqual(r.summary);
});

test("an interrupted preparation, a refusal and a different speaker leave the second offer open to review", () => {
  const r = read([say(1, "snacks"), snack(12, "s"), finish(14, "s", "interrupted"),
    e(15, "verb", { verb: "take", params: { item: "snacks" }, ok: false }),
    { ...say(16, "snacks"), agent: "b" }, { ...snack(16, "other"), agent: "b" }, say(18, "snacks"),
    snack(21, "another"), finish(66, "another")]);
  expect(r.rows[1]?.items[0]?.related).toMatchObject([{ taskId: "other", afterSec: 0 }]);
  expect(r.summary).toMatchObject({ refused: 1, relatedStarts: 3, relatedCompletions: 1, repeatedItems: 1, repeatedWithoutResult: 1 });
  expect(r.rows[0]?.items[0]).toMatchObject({ again: { afterSec: 17, beforeResult: true },
    related: [{ status: "interrupted" }, { status: "completed" }] });
});

test("only follow new preparation by the same person and never borrow a terminal event across actors, tasks or the cutoff", () => {
  const coffee = e(20, "used", { taskId: "c", action: "make coffee", thing: "kettle", durationSec: 75 });
  const end = e(95, "task_end", { taskId: "c", action: "make coffee", prop: "kettle", status: "completed" });
  const cases = [say(2, "cup of coffee"), coffee, { ...end, agent: "b" }, { ...end, taskId: "wrong" }, { ...end, place: "elsewhere" }, end];
  expect(read(cases).summary.relatedCompletions).toBe(1);
  expect(read(cases, 95).rows[0]?.items[0]?.related).toMatchObject([{ action: "make coffee", status: "unobserved", endAfterSec: null }]);
  expect(read([coffee, say(30, "coffee"), end]).summary.relatedStarts).toBe(0);
  expect(read([say(1, "fruit"), snack(302, "too-late"), say(303, "fruit")]).summary).toMatchObject({ relatedStarts: 0, repeatedItems: 0 });
  expect(read([say(1, "bread"), snack(4, "s"), finish(49, "s")]).summary.relatedStarts).toBe(0);
});

test("the order of a second mention and a receipt inside one second matters", () => {
  const take = e(3, "take", { item: "Bruno's pencils" });
  expect(read([say(1, "pencils"), say(3, "pencils"), take]).summary.repeatedWithoutResult).toBe(1);
  expect(read([say(1, "pencils"), take, say(3, "pencils")]).summary.repeatedWithoutResult).toBe(0);
});
