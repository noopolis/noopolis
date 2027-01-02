import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, decisionEvidence } from "./index.ts";

const action = (verb: string, ok: boolean, rest = {}) => ({ kind: "verb", verb, ok, ...rest });
const read = action("read", true, { params: { from: "phone" }, result: "Nothing in phone.", readStatus: "empty" });
const unavailable = action("read", false, { params: { from: "kitchen" }, result: "Unknown source.", readStatus: "unavailable" });
const content = action("read", true, { result: "Heard:\n- Can you see it?", readStatus: "content" });
const wait = action("wait", true), failed = action("take", false), use = action("use", true);
function trace(outcome: string, ...events: object[]) {
  const rows = [{ kind: "wake", heardLines: ["a"] }, ...events, { kind: "decided", outcome }];
  return buildBehaviorTrace({ durationSec: 120, simSecondsPerTick: 1,
    worldEvents: rows.map(row => ({ tick: 1, agent: "b", place: "home", ...row })) });
}

it("separates successful observation, no results, waits and refused action", () => {
  for (const [outcome, events] of [
    ["empty-read", [read, read]], ["observed", [unavailable, read, content]], ["refused", [unavailable]],
    ["refused", [failed, read]], ["wait", [read, wait]], ["wait", [wait, failed, content]], ["acted", [read, use, wait]],
  ] as const) {
    const t = trace(outcome, ...events);
    expect(decisionEvidence(t)[0]).toMatchObject({ outcome });
    expect(auditBehavior(t).decisions.unresolved).toEqual([]);
  }
  const a = auditBehavior(trace("empty-read", unavailable, read, read));
  expect(a.review.lookups).toMatchObject([{ agent: "b", outcome: "empty-read", onlyReads: true,
    attempts: 3, empty: 2, unavailable: 1, sources: ["kitchen", "phone", "phone"], heardLines: ["a"] }]);
});

it("reconstructs an old read without certifying that its source existed, and keeps the original label", () => {
  const old = action("read", true, { params: { from: "kitchen" }, result: "Nothing in kitchen." });
  const a = auditBehavior(trace("acted", old));
  expect(a.decisions.outcomes).toEqual({ "empty-read": 1 });
  expect(a.decisions.unresolved).toEqual([]);
  expect(a.review.lookups).toMatchObject([{ recorded: "acted", empty: 1, unverified: 1, unavailable: 0 }]);
  expect(auditBehavior(trace("acted", old, wait)).decisions.outcomes).toEqual({ wait: 1 });
  expect(auditBehavior(trace("acted", old, failed)).decisions.outcomes).toEqual({ refused: 1 });
});

it("refuses invented activity, a forged read status, and attempts to count automatic effects as choices", () => {
  for (const t of [
    trace("observed", { ...content, result: "OK" }), trace("acted", read), trace("observed", read), trace("acted", unavailable),
    trace("observed", { ...read, readStatus: "content" }), trace("empty-read", { ...read, ok: false }),
    trace("acted", { kind: "return-item", item: "milk" }), trace("acted", { kind: "abandon-basket" }),
  ]) expect(auditBehavior(t).decisions.unresolved).toMatchObject([{ outcome: "inconsistent" }]);
});
