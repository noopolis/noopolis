import { withInboxResult } from "./inbox-test-support.ts";
import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";

const first = { kind: "say", line: "A", tick: 0, agent: "jay", to: "kit", place: "shop", text: "Any spare cardboard boxes?" };
const received = { kind: "heard", agent: "kit", tick: 2, band: "clear", as: "Jay", line: "A" };
const prompt = { kind: "wake", tick: 3, agent: "kit", text: "Jay said: “" + first.text + "”", heardLines: ["A"] };
const answer = { kind: "phone", tick: 100, agent: "kit", to: "jay", messageId: "k", text: "Sorry, no spare boxes here." };
const read = { kind: "phone-presented", tick: 210, agent: "jay", from: "kit", messageId: "k", text: answer.text, via: "read" };
const wake = { kind: "wake", tick: 2000, agent: "jay", text: "PRIVATE" };
const again = { ...first, line: "B", tick: 2000, place: "home", text: "Have you got spare boxes or tape?" };
const trace = (...worldEvents: Record<string, unknown>[]) => buildBehaviorTrace({ worldEvents: worldEvents.flatMap(withInboxResult), durationSec: 3600, simSecondsPerTick: 1 });
const question = (...events: Record<string, unknown>[]) => auditBehavior(trace(first, received, prompt, ...events)).review.renewedQuestions.rows;

it("links words in a question with an intervening verified text across place and time", () => {
  expect(question(answer, read, wake, again)).toMatchObject([{ firstShown: "00:00:03", shared: ["spare", "boxes"],
    answers: [{ via: "phone", sinceSec: 1790, wordsInPrompt: false }] }]);
  expect(question(answer, read, { ...wake, text: answer.text }, again)[0]?.answers[0]?.wordsInPrompt).toBe(true);
  const pairs = observerTimeline(trace(first, received, prompt, answer, read, wake, again)).pairs;
  expect(pairs.some(p => p.label.includes("spare, boxes") && p.label.includes("phone"))).toBe(true);
  expect(JSON.stringify(pairs)).not.toContain("PRIVATE");
});

it("keeps an unknown reply separate from a late, invisible or different text", () => {
  for (const seen of [[], [{ ...read, from: "max" }], [{ ...read, via: "prompt" }]])
    expect(question(answer, ...seen, again)).toMatchObject([{ answers: [] }]);
  expect(question(answer, again, { ...read, tick: 2043 })).toMatchObject([{ answers: [] }]);
  expect(question(answer, again, { ...read, tick: 2000 })).toMatchObject([{ answers: [] }]);
  expect(auditBehavior(trace(first, received, answer, read, again)).review.renewedQuestions.rows)
    .toMatchObject([{ firstShown: null, answers: [] }]);
  expect(question(answer, read, { ...again, tick: 299 }, { ...again, to: "max" }, { ...again, text: "Who has boxes?" })).toEqual([]);
});

it("orders a renewed question by its draft, before an intervening message could have been read", () => {
  const draft = { tick: 1990, kind: "phone-draft", agent: "jay", to: "kit", messageId: "xy", durationSec: 10 };
  const next = { ...again, kind: "phone", composed: true, messageId: "xy" };
  expect(question(answer, draft, { ...read, tick: 1991 }, next)).toMatchObject([{ answers: [] }]);
  expect(question(answer, read, draft, next)[0]?.answers).toHaveLength(1);
});

it("checks for an earlier received text at the next opportunity after a related remark", () => {
  const said = { ...again, text: "Trying Kit for boxes." };
  const seen = { ...read, sender: "Álex (@kit)" };
  const cue = { ...said, text: "Trying Alex for boxes." };
  const next = { ...wake, tick: 2300, text: "Earlier “" + seen.text + "”" };
  const summary = (...events: Record<string, unknown>[]) => auditBehavior(trace(answer, seen, ...events)).review.textRevisits;
  expect(summary(wake, cue, next)).toMatchObject({ seen: 1, linked: 1,
    rows: [{ earlier: 210, t: 2000, shared: ["boxes"], named: true, next: "00:38:20", wordsInPrompt: true }] });
  expect(summary(wake, again, { ...next, tick: 2301 }).rows).toMatchObject([{ next: null, wordsInPrompt: null }]);
  expect(summary(wake, again, { ...next, text: "Something else." }, { ...next, tick: 2301 }).rows)
    .toMatchObject([{ wordsInPrompt: false }]);
  expect(summary({ ...again, tick: 509 }, said, { ...again, agent: "kit" }, { ...cue, kind: "phone" }).rows).toEqual([]);
  expect(auditBehavior(trace(answer, again)).review.textRevisits.seen).toBe(0);
  expect(auditBehavior(trace(answer, { ...seen, text: "Different" }, again)).review.textRevisits.seen).toBe(0);
  expect(summary({ ...again, tick: 510 }).rows).toHaveLength(1);
  expect(JSON.stringify(observerTimeline(trace(answer, seen, wake, cue, next)).pairs)).not.toContain("PRIVATE");
});
