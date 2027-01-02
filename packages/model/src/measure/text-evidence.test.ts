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

const reply = { ...send, agent: "q", to: "p", tick: 10, text: "I’m here.", messageId: "reply", composed: true };
const draft = { ...reply, tick: 7, kind: "phone-draft", durationSec: 3, characters: 9, typingWpm: 36 };
const cancel = { ...draft, tick: 9, kind: "phone-cancel" };

it("distinguishes first display, a same-tick choice and the later outgoing message", () => {
  const actual = trace(send, seen, cue, draft, reply);
  expect(textEvidence(actual)).toMatchObject({ checked: 1, errors: [], timing: {
    checked: 1, drafts: [{ status: "sent", characters: 9, afterSec: 3 }],
    returns: [{ earlier: 7, t: 10, seconds: 3, inSameTick: false, startsAfterSec: 0, beganBeforeDisplay: false, impliedWpm: 36 }],
  } });
  const text = renderScreenplay(actual, { observableOnly: true });
  expect(text).toContain("00:00:07 [phone] *q starts writing a text to p*");
  expect(text.indexOf("I’m here.")).toBeGreaterThan(text.indexOf("00:00:10"));
  expect(textEvidence(trace(send, draft, seen, cue, reply)).timing.returns[0]?.beganBeforeDisplay).toBe(true);
  expect(textEvidence(trace(send, seen, cue, { ...reply, tick: 7, composed: false })).timing.returns).toMatchObject([
    { seconds: 0, inSameTick: true, startsAfterSec: null, impliedWpm: null, beganBeforeDisplay: null },
  ]);
});

it("does not count one message as multiple turns back or invent an opportunity for an invalid presentation", () => {
  const newer = [{ ...send, messageId: "two" }, seen, { ...seen, messageId: "two" }, { ...cue, text: cue.text + " " + cue.text }];
  const later = { ...reply, composed: false, messageId: "three", tick: 11 };
  expect(textEvidence(trace(send, ...newer, draft, reply, later)).timing.returns).toHaveLength(1);
  expect(textEvidence(trace(send, seen, draft, reply)).timing.returns).toEqual([]);
  expect(textEvidence(trace(send, { ...reply, tick: 7, composed: false }, seen, cue)).timing.returns).toEqual([]);
});

it("censors work at the edge of a recording and distinguishes a cancelled draft from a send", () => {
  const cancelled = trace(send, seen, cue, draft, cancel);
  expect(textEvidence(cancelled)).toMatchObject({ errors: [], timing: { drafts: [{ status: "cancelled" }], returns: [] } });
  expect(renderScreenplay(cancelled, { observableOnly: true })).not.toContain(reply.text);
  expect(textEvidence(trace(send, { ...draft, tick: 9 }))).toMatchObject({ errors: [], timing: { drafts: [{ status: "cutoff" }] } });
  const coarse = buildBehaviorTrace({ worldEvents: [{ ...draft, tick: 0, durationSec: 7, characters: 20 }], simSecondsPerTick: 5, durationSec: 10 });
  expect(textEvidence(coarse)).toMatchObject({ errors: [], timing: { drafts: [{ status: "cutoff" }] } });
});

it.each([
  [[draft, { ...reply, tick: 8 }], "before composition"],
  [[draft, { ...reply, text: "Longer answer." }], "length changed"],
  [[draft, { ...reply, to: "elsewhere" }], "participants"],
  [[draft, cancel, reply], "cancelled text was sent"],
  [[draft, draft, reply], "duplicate draft event"],
  [[draft, { ...draft, tick: 8, messageId: "other" }, reply], "overlapping drafts"],
  [[{ ...draft, characters: 4 }, reply], "inconsistent typing duration"],
  [[draft], "no outcome"],
  [[reply], "send without a draft"],
  [[cancel], "cancellation without a draft"],
  [[draft, cancel, { ...seen, tick: 11, messageId: draft.messageId }], "unsent draft presented"],
] as const)("detects a broken composition record without requiring a later read %#", (events, problem) => {
  const metric = TRACE_METRICS["text-integrity"](trace(send, ...events));
  expect(metric.ok).toBe(false);
  expect(metric.evidence.some(e => e.summary.includes(problem))).toBe(true);
});

const opened = { ...seen, sender: "Pat", via: "read", readId: "open-once" };
const returned = { agent: "q", tick: 7, kind: "verb", verb: "read", params: { from: "Phone" }, ok: true,
  readId: opened.readId, readStatus: "content", result: "To your phone, on Moltnet:\n- Pat: “Outside” (text only, no attachments)" };

it("requires an inbox result to use a read as a verified display or a reply opportunity", () => {
  const partial = trace(send, { ...seen, via: "read" }, { ...reply, composed: false });
  expect(textEvidence(partial)).toMatchObject({ checked: 0, records: [{ status: "unverified-read" }, { status: "no-presentation-recorded" }], errors: [], timing: { returns: [] } });
  expect(TRACE_METRICS["text-integrity"](partial).noEvidence).toContain("no matched");
  for (const e of [returned, { ...returned, params: {}, result: "Heard:\n- Pat: “Outside”\n" + returned.result }]) {
    expect(textEvidence(trace(send, opened, e))).toMatchObject({ checked: 1, records: [{ status: "presented" }], errors: [] });
  }
  for (const events of [
    [opened], [returned, opened], [{ ...seen, via: "read" }, cue],
    [opened, { ...returned, readId: "other" }, returned], [opened, { ...returned, agent: "sam" }],
    [opened, { ...returned, ok: false }], [opened, { ...returned, tick: 8 }],
    [opened, { ...returned, readStatus: "empty" }], [opened, { ...returned, params: { from: "here" } }],
    [opened, { ...returned, result: "Heard:\n- Pat: “Outside”" }],
    [opened, { ...returned, result: returned.result.replace("Pat", "Sam") }],
    [opened, { ...returned, result: returned.result.replace("Outside", "Outside now") }],
  ]) {
    const evidence = textEvidence(trace(send, ...events, { ...reply, composed: false }));
    expect(evidence.errors[0]?.summary, JSON.stringify(events)).toContain("inbox");
    expect(evidence.timing.returns).toEqual([]);
  }
});

it("does not reuse one line in the inbox for two reports of the same words", () => {
  const twice = [send, { ...send, messageId: "too" }, opened, { ...opened, messageId: "too" }];
  expect(textEvidence(trace(...twice, returned)).errors).toHaveLength(1);
  const result = returned.result + "\n- Pat: “Outside”";
  expect(textEvidence(trace(...twice, { ...returned, result }))).toMatchObject({ checked: 2, errors: [] });
});

it("shows possible claims during a draft separately from the send and unrelated remarks", () => {
  const say = { kind: "say", agent: "q", to: "r", line: "one", tick: 8, text: "Told him." };
  const prompt = { ...cue, tick: 8, text: "You are typing a text to Patrick (2s left)." };
  const inspect = (line: string) => textEvidence(trace(draft, prompt, { ...say, text: line }, reply));
  for (const line of ["Told him.", "Yeah, I already sent it.", "I've just texted her.", "Sent!"]) {
    expect(inspect(line)).toMatchObject({ errors: [], timing: { pendingSpeech: [{ agent: "q", to: "p", addressed: "r",
      claim: true, reminder: true, secondsUntilOutcome: 2, terminal: "phone" }] } });
  }
  for (const line of ["Diego texted.", "She told me.", "Sent it?", "I haven't sent it.", "I will tell him."]) {
    expect(inspect(line).timing.pendingSpeech[0]?.claim).toBe(false);
  }
  expect(textEvidence(trace(draft, { ...say, agent: "p" }, reply)).timing.pendingSpeech).toEqual([]);
  expect(textEvidence(trace(draft, say, cancel)).timing.pendingSpeech).toMatchObject([{ terminal: "phone-cancel", reminder: null }]);
  expect(textEvidence(trace(draft, cancel, { ...say, tick: 9 })).timing.pendingSpeech).toEqual([]);
});

it("uses order within a second and leaves unfinished or inconsistent drafts distinct", () => {
  const say = { kind: "say", agent: "q", line: "one", tick: 10, text: "I told her." };
  const inspect = (...events: Record<string, unknown>[]) => textEvidence(trace(...events)).timing.pendingSpeech;
  expect(inspect(draft, say, reply)).toMatchObject([{ secondsUntilOutcome: 0 }]);
  expect(inspect(draft, reply, say)).toEqual([]);
  expect(inspect(draft, say, { ...reply, to: "other" })).toEqual([]);
  expect(inspect({ ...draft, tick: 9 }, say)).toMatchObject([{ terminal: null, secondsUntilOutcome: null }]);
});
