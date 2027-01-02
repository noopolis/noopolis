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

test("reviews a pair once even if two items return, with separate new and shared clear listeners", () => {
  const heard = (t: number, agent: string, band = "clear") => e(t, "heard", { agent, band, line: "l" + t, text: band === "partial" ? "I'll ..." : undefined });
  const rows = [say(1, "milk and bread"), heard(1, "b"), heard(1, "c", "partial"),
    say(11, "bread and milk"), heard(11, "b"), heard(11, "c")];
  const result = read(rows);
  expect(result.summary.repeatedItems).toBe(2);
  expect(result.renewals.summary).toMatchObject({ pairs: 1, laterClear: 1, shared: 1, exact: 0, withinTen: 1, priority: 0 });
  expect(result.renewals.rows).toMatchObject([{ items: ["milk", "bread"], shared: ["b"], added: ["c"], priority: false }]);
  expect(read(rows.slice(0, -1)).renewals.rows[0]?.priority).toBe(true);
  const timeline = observerTimeline(trace(rows));
  expect(timeline.summary.continuity.renewedPickups).toEqual(result.renewals.summary);
  expect(timeline.pairs.filter(p => p.label.includes("offered again"))).toHaveLength(1);
});

test("keep exact lines after ten seconds and check attempts by the same speaker in event order, including refusals", () => {
  const go = e(25, "verb", { verb: "go", params: { to: "lounge" }, ok: false });
  const a = say(1, "milk"), b = say(25, "milk");
  expect(read([a, b, go]).renewals.rows[0]).toMatchObject({ exact: true, attempts: [], priority: true });
  expect(read([a, go, b]).renewals.rows[0]).toMatchObject({ attempts: [{ verb: "go", ok: false }], priority: false });
  expect(read([a, { ...go, agent: "other" }, b]).renewals.rows[0]?.priority).toBe(true);
  expect(read([a, { ...go, ok: undefined }, b]).renewals.rows[0]?.priority).toBe(true);
  expect(read([a, { ...b, text: "I'm going to get milk." }]).renewals.rows[0]?.priority).toBe(false);
});

test("leaves missing, ambiguous and pending listener evidence unranked", () => {
  const a = say(1, "milk"), b = say(2, "milk");
  for (const events of [[a, { ...b, line: "" }], [a, { ...b, line: "l1" }],
    [a, b, e(2, "listening", { line: "l2", agent: "other", band: "clear" })]]) {
    const result = read(events).renewals;
    expect(result.summary).toMatchObject({ pairs: 1, unknown: 1, priority: 0 });
    expect(result.rows[0]?.priority).toBeNull();
  }
});
