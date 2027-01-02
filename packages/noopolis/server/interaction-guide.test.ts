import { describe, expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace } from "@noopolis/model";
import { reviewGuide } from "./interaction-guide.ts";

const at = (tick: number, kind: string, fields: Record<string, unknown>) =>
  ({ tick, kind, agent: "a", place: "home", room: "kitchen", ...fields });
const say = (tick: number, text: string) => at(tick, "say", { text, line: String(tick) });
const task = (tick: number, taskId: string, status = "", agent = "a") =>
  at(tick, status ? "task_end" : "used", { agent, taskId, action: "wipe groceries", prop: "table", durationSec: 60, status });
const observe = (events: Record<string, unknown>[], durationSec = 80) =>
  auditBehavior(buildBehaviorTrace({ worldEvents: [at(0, "spot", { spot: "kitchen" }), ...events], simSecondsPerTick: 1, durationSec }));
const full = { observableOnly: true };

describe("an observer's index of possible follow-through", () => {
  it("links a speaker to their own retries and distinguishes ongoing from future work", () => {
    const report = observe([
      say(1, "I'll wipe it."), say(2, "I’ll wipe the counter."),
      task(3, "someone", "", "b"), task(4, "first"), say(5, "Let me just wipe this bag."),
      task(7, "first", "interrupted"), task(8, "second"), task(63, "someone", "completed", "b"),
      task(68, "second", "completed"), say(69, "I’ll wipe the groceries."),
    ]);
    expect(report.review.taskMentions).toMatchObject([
      { t: 1, attempts: [{ active: false, status: "interrupted" }, { active: false, status: "completed" }] },
      { t: 5, attempts: [{ active: true, taskId: "first" }, { active: false, taskId: "second" }] },
      { t: 69, attempts: [], observedAfterSec: 11 },
    ]);
    const index = reviewGuide(report, full);
    expect(index).toContain("00:00:04 → 00:00:07 interrupted, 00:00:08 → 00:01:08 completed");
    expect(index).toContain("00:00:04 (already under way)");
    expect(index).not.toContain("00:00:03");
    expect(index).not.toContain("00:01:09");
  });

  it("respects same-tick ordering, the observation window and the 15 minute search limit", () => {
    const report = observe([
      task(1, "old"), task(61, "old", "completed"), say(61, "I will wipe the bag."),
      task(950, "late"), task(1010, "late", "completed"), task(1011, "later"),
    ], 1050);
    expect(report.review.taskMentions).toMatchObject([{ observedAfterSec: 900,
      attempts: [{ taskId: "late", terminal: null, status: "no ending in window" }] }]);
    expect(reviewGuide(report, full)).not.toContain("completed");
    expect(reviewGuide(observe([task(2, "censored"), say(3, "I'll wipe the bag.")], 40), full)).toContain("already under way");
    expect(reviewGuide(observe([task(2, "missing"), say(63, "I'll wipe the bag.")]), full)).toBe("");
  });

  it("never expands restricted slices or indexes private messages, prompts or unrelated objects", () => {
    const line = say(1, "I'll wipe it.");
    const events = [task(4, "task"), task(64, "task", "completed")];
    const report = observe([line, ...events]);
    expect(reviewGuide(report, full)).toContain("possible wipe groceries");
    for (const filter of [{ fromMinute: 0 }, { toMinute: 1 }, { maxLines: 10 }, { places: ["home"] }, { observableOnly: false }]) {
      expect(reviewGuide(report, { ...full, ...filter })).toBe("");
    }
    expect(reviewGuide(report)).toBe("");
    expect(reviewGuide(observe([{ ...line, kind: "wake" }, { ...line, kind: "text" },
      say(3, "He'll wipe the bag. I'll wipe the counter."), ...events]), full)).toBe("");
  });
});
