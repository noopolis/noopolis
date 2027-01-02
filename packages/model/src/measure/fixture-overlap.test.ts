import { it, expect } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";

const work = (agent: string, at: number, length: number, extra: Record<string, unknown> = {}) => {
  const common = { agent, taskId: "t-" + agent, room: "open room", place: "flat", zone: "kitchen",
    action: "check fridge", prop: "fridge", durationSec: length, ...extra };
  return [{ ...common, tick: at, kind: "home-action" }, { ...common, tick: at + length, kind: "task_end", status: "completed" }];
};
const run = (...rows: ReturnType<typeof work>[]) => buildBehaviorTrace({
  durationSec: 60, simSecondsPerTick: 1,
  worldEvents: [{ tick: 0, kind: "arrive", agent: "a", place: "flat" }, ...rows.flat().sort((a, b) => a.tick - b.tick)] });
const snack = work("a", 1, 45, { action: "get snack" });

it("keeps time shared at a fixture separate from a collision or a confirmed sighting", () => {
  const t = run(snack, work("b", 15, 20), work("c", 32, 14));
  const a = auditBehavior(t);
  expect(a.activity.errors).toEqual([]);
  expect(a.review.fixtures).toMatchObject({ usableStarts: 3, skipped: 0, overlaps: [
    { first: "a", second: "b", seconds: 20, prop: "fridge", jointSec: null, bothDepicted: false, exclusive: false },
    { first: "a", second: "c", seconds: 14 }, { first: "b", second: "c", seconds: 3 }] });
  expect(observerTimeline(t).pairs.some(p => p.label.includes("20s overlap"))).toBe(true);
});

it("skips incomplete, distinct and merely consecutive work, and preserves hard failures", () => {
  for (const other of [work("b", 46, 12), work("b", 15, 20, { zone: "living room" }),
    work("b", 15, 20, { place: "other" }), work("b", 15, 20, { room: "other" }),
    work("b", 15, 20, { prop: "table" }), work("b", 15, 20, { taskId: "" }), work("b", 15, 20).slice(0, 1)])
    expect(auditBehavior(run(snack, other)).review.fixtures.overlaps).toEqual([]);
  const kettle = { prop: "kettle", action: "make mate" };
  const a = auditBehavior(run(work("a", 1, 20, kettle), work("b", 2, 20, kettle)));
  expect(JSON.stringify(a.activity.errors)).toContain("overlapping use of exclusive kettle");
  expect(a.review.fixtures.skipped).toBe(1);
});

it("does not infer one object from two people doing the same kind of work", () => {
  const book = { action: "read", prop: "book" };
  const reading = work("a", 1, 20, { ...book, toolId: "my-book" });
  for (const [toolId, relation] of [["my-book", "same"], ["your-book", "different"], ["", null]]) {
    const t = run(reading, work("b", 2, 20, { ...book, toolId }));
    expect(auditBehavior(t).review.fixtures.overlaps).toMatchObject([{ seconds: 19, tool: relation, material: null }]);
  }
});

it("checks joint seconds within the overlap and does not fill unrelated or coincident holes", () => {
  const t = run(snack, work("b", 15, 20));
  const span = (agent: string, begin: number, end: number, zone = "kitchen") => ({
    agent, begin, end, zone, sleeping: false, taskId: "t-" + agent,
    activity: t.tasks?.find(x => x.agent === agent)?.label ?? "", room: "open room", place: "flat",
  });
  const check = (...spans: ReturnType<typeof span>[]) =>
    auditBehavior({ ...t, body: { spans, frames: 60 } }).review.fixtures.overlaps[0];
  expect(check(span("a", 2, 46), span("b", 15, 35))).toMatchObject({ jointSec: 20, bothDepicted: true });
  expect(check(span("a", 1, 25), span("b", 15, 25), span("a", 26, 46), span("b", 26, 35)))
    .toMatchObject({ jointSec: 19, bothDepicted: false });
  expect(check(span("a", 1, 25), span("b", 15, 26), span("a", 26, 46), span("b", 27, 35))?.jointSec).toBe(18);
  expect(check(span("a", 1, 46, ""), span("b", 15, 35))?.jointSec).toBe(0);
  expect(check(span("a", 1, 46), span("b", 15, 35), span("b", 16, 19))?.jointSec).toBe(17);
});

it("converts frame ticks to seconds at a nonzero start and clips both ends", () => {
  const t = run(work("a", 1, 20), work("b", 9, 20));
  const tasks = (t.tasks ?? []).map(x => ({ ...x, t: 3601 + x.t }));
  const spans = tasks.filter(x => x.kind === "start").map(x => ({ agent: x.agent, taskId: x.taskId,
    activity: x.label, place: x.place, room: x.room, zone: x.zone ?? "", sleeping: false,
    begin: x.agent === "a" ? 1 : 5, end: x.agent === "a" ? 11 : 15 }));
  const trace = { ...t, tasks, startSec: 3600, simSecondsPerTick: 2, body: { frames: 30, spans } };
  expect(auditBehavior(trace).review.fixtures.overlaps[0]).toMatchObject({ seconds: 12, jointSec: 12, bothDepicted: true });
});
