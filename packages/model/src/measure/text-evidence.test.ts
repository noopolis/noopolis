import { expect, it } from "vitest";
import { buildBehaviorTrace, renderScreenplay } from "./behavior-trace.ts";
import { TRACE_METRICS } from "./behavior-invariants.ts";
import { textEvidence } from "./text-evidence.ts";

const send = { kind: "phone", agent: "p", to: "q", messageId: "m", text: "Outside", tick: 4 };
const seen = { kind: "phone-presented", agent: "q", from: "p", messageId: "m", text: "Outside", via: "prompt", tick: 7 };
const cue = { kind: "wake", agent: "q", text: "Text message from Pat (@p): “Outside”", tick: 7 };
const trace = (...worldEvents: Record<string, unknown>[]) => buildBehaviorTrace({ simSecondsPerTick: 1, durationSec: 12, worldEvents });

it("checks order, participants and actual presentation without treating a presentation as a reply", () => {
  const actual = trace(send, seen, cue);
  expect(textEvidence(actual)).toMatchObject({ checked: 1, records: [{ status: "presented", afterSec: 3 }], errors: [] });
  expect(trace(send, seen, cue).speech).toHaveLength(1);
  expect(renderScreenplay(actual, { observableOnly: true })).toContain("00:00:07 [phone] *q is shown a text from p*");
  expect(textEvidence(trace(send, { ...seen, via: "read" })).errors).toEqual([]);
});

it.each([
  [{ ...seen, tick: 4 }, cue, "too early"],
  [{ ...seen, agent: "x" }, cue, "wrong participants"],
  [{ ...seen, from: "x" }, cue, "wrong participants"],
  [{ ...seen, text: "Inside" }, cue, "different message"],
  [seen, { ...cue, text: "An old plan" }, "missing from recipient"],
  [seen, { ...seen }, "multiple first"],
] as const)("rejects a faulty receipt %#", (receipt, next, issue) => {
  const metric = TRACE_METRICS["text-integrity"](trace(send, receipt, next));
  expect(metric.ok).toBe(false);
  expect(metric.evidence[0]?.summary).toContain(issue);
});

it("distinguishes missing instrumentation, a pending text and an old text from a checked receipt", () => {
  const partial = trace({ ...send, messageId: "" }, send, { ...seen, messageId: "earlier" }, cue);
  expect(textEvidence(partial)).toMatchObject({ unlinked: 1, checked: 0, errors: [],
    records: [{ status: "unknown" }, { status: "no-presentation-recorded", observedAfterSec: 8 }] });
  expect(TRACE_METRICS["text-integrity"](partial).noEvidence).toContain("no matched");
});

it("requires the words in the message itself, and the displayed sender when available", () => {
  const fromPat = { ...seen, sender: "Pat (@p)" };
  const text = "Text message from Sam (@s): “Outside”";
  expect(textEvidence(trace(send, fromPat, { ...cue, text })).errors).toHaveLength(1);
  expect(textEvidence(trace(send, fromPat, cue)).errors).toEqual([]);
  const recall = "Text message from Pat (@p): “Hello” Yesterday you said “Outside”";
  expect(textEvidence(trace(send, seen, { ...cue, text: recall })).errors).toHaveLength(1);
});

it("cannot count the same line in one wake twice for identical messages", () => {
  const first = [send, { ...send, messageId: "m2" }, seen, { ...seen, messageId: "m2" }];
  expect(textEvidence(trace(...first, cue)).errors).toHaveLength(1);
  expect(textEvidence(trace(...first, { ...cue, text: cue.text + " " + cue.text })).errors).toEqual([]);
});
