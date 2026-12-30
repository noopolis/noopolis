import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace } from "./index.ts";
import { observerTimeline } from "./observer-timeline.ts";
import { TRACE_METRICS } from "./behavior-invariants.ts";

const home = { agent: "a", place: "flat", room: "living room" };
const work = { kind: "used", tick: 4, ...home, action: "tune", prop: "cello case", durationSec: 20, taskId: "work" };
const draft = { kind: "phone-draft", ...home, tick: 8, messageId: "sms", to: "b", characters: 30, typingWpm: 36, durationSec: 10 };
function pair(task = work, typing = draft, end = 32, cancelAt?: number, interruptedAt?: number) {
  const events = [
    { ...home, tick: 0, kind: "arrive" },
    task, typing,
    { ...task, kind: "task_end", tick: interruptedAt ?? task.tick + task.durationSec, status: interruptedAt === undefined ? "completed" : "interrupted" },
    { ...typing, kind: cancelAt === undefined ? "phone" : "phone-cancel", tick: cancelAt ?? typing.tick + 10, text: "x".repeat(30), composed: true },
  ];
  return buildBehaviorTrace({ worldEvents: events.filter(e => e.tick < end).sort((a, b) => a.tick - b.tick),
    durationSec: end, simSecondsPerTick: 1 });
}

it.each([["cello case", "tune"], ["cello case", "practice"], ["cello case", "play"], ["sewing table", "sew mask"],
  ["sewing table", "hem"], ["table", "cut cardboard"], ["window", "applaud"], ["sink", "wash hands"]] as const)(
  "does not credit the full %s work period while typing during %s", (prop, action) => {
    const trace = pair({ ...work, prop, action });
    expect(auditBehavior(trace).activity.typing).toMatchObject([{ seconds: 10, exclusive: true, taskId: "work", messageId: "sms" }]);
    expect(TRACE_METRICS["task-integrity"](trace)).toMatchObject({ ok: false, violations: 1 });
  });

it("counts only the intersecting observed intervals, including cancellations and cutoff", () => {
  const see = (trace: ReturnType<typeof pair>) => auditBehavior(trace).activity.typing.map(x => x.seconds);
  expect(see(pair(work, draft, 13))).toEqual([5]);
  expect(see(pair(work, draft, 32, 12))).toEqual([4]);
  expect(see(pair(work, draft, 32, undefined, 9))).toEqual([1]);
  expect(see(pair(work, draft, 32, undefined, 8))).toEqual([]);
  expect(see(pair({ ...work, tick: 15 }))).toEqual([3]);
  expect(see(pair({ ...work, tick: 18 }))).toEqual([]);
  expect(see(pair(work, { ...draft, tick: 24 }))).toEqual([]);
  expect(see(pair(work, { ...draft, agent: "b", to: "a" }))).toEqual([]);
});

it("keeps ambiguous activity overlap available for review without treating it as a violation", () => {
  for (const [prop, action] of [["desk", "use laptop"], ["window", "look outside"], ["radio", "play"], ["table", "eat"]] as const) {
    const trace = pair({ ...work, prop, action });
    expect(auditBehavior(trace).activity.typing).toMatchObject([{ seconds: 10, exclusive: false }]);
    expect(TRACE_METRICS["task-integrity"](trace).ok).toBe(true);
  }
});

it("locates a conflict when the second activity starts, keeping the earlier context", () => {
  const trace = pair({ ...work, durationSec: 600 }, { ...draft, tick: 570 }, 610);
  const audit = auditBehavior(trace);
  expect(audit.activity.errors).toMatchObject([{ clock: "00:09:30", t: 570, issue: "two-handed work overlaps text composition" }]);
  expect(TRACE_METRICS["task-integrity"](trace).evidence).toMatchObject([{ clock: "00:09:30" }]);
  const link = observerTimeline(trace).pairs.find(p => p.label.includes("typing while"));
  expect(link).toMatchObject({ first: { index: 0, clock: "00:00:04" }, last: { index: 9, clock: "00:09:30" } });
  expect(link?.label).toContain("10s");
});

it("preserves unstarted work only when setting it aside preceded the draft", () => {
  const start = { ...work, action: "practice", durationSec: 300 };
  const pause = { ...start, kind: "task_end", status: "interrupted", reason: "typing a text" };
  const message = { ...draft, tick: 4 };
  const cancel = { ...message, kind: "phone-cancel" };
  const resume = { ...start, taskId: "resumed", timing: "remaining", resumedFrom: "work", tick: 14 };
  function check(...events: Record<string, unknown>[]) {
    const trace = buildBehaviorTrace({ durationSec: 20, simSecondsPerTick: 1, worldEvents: [
      { ...home, kind: "arrive", tick: 0 }, ...events, resume,
    ] });
    return auditBehavior(trace).activity.errors.map(e => e.issue);
  }
  expect(check(start, pause, message, cancel)).toEqual([]);
  expect(check(message, start, pause, { ...cancel, tick: 14 })).toContain("resumption inconsistent with interrupted work");
  expect(check(message, cancel, start, pause)).toContain("resumption inconsistent with interrupted work");
  expect(check(start, message, pause, cancel)).toContain("resumption inconsistent with interrupted work");
});

it("detects an impossible start between draft and cancellation on one tick without inventing seconds of work", () => {
  const start = { ...work, tick: 8 }, stop = { ...start, kind: "task_end", status: "interrupted" };
  const cancel = { ...draft, kind: "phone-cancel" };
  const check = (...events: Record<string, unknown>[]) => auditBehavior(buildBehaviorTrace({
    worldEvents: [{ ...home, tick: 0, kind: "arrive" }, ...events], durationSec: 20, simSecondsPerTick: 1,
  })).activity;
  for (const rows of [[draft, start, stop, cancel], [draft, start, cancel, stop], [start, draft, stop, cancel],
    [start, draft, cancel, stop], [draft, start, stop, { ...cancel, tick: 12 }]]) {
    const a = check(...rows);
    expect(a.typing).toEqual([]);
    expect(a.errors).toMatchObject([{ issue: "two-handed work and typing started out of order" }]);
  }
  expect(check(start, stop, draft, cancel).errors).toEqual([]);
  expect(check(draft, cancel, start, stop).errors).toEqual([]);
  expect(check(draft, { ...start, tick: 18 }, { ...stop, tick: 18 }, { ...cancel, tick: 18 }).errors).toEqual([]);
  expect(check(draft, { ...start, action: "listen" }, { ...stop, action: "listen" }, cancel).errors).toEqual([]);
});
