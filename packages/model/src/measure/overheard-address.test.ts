import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline, overheardClips } from "./index.ts";

const say = (tick: number, agent: string, to: string, line: string, place = "shop") =>
  ({ kind: "say", tick, agent, place, to, line, text: line });
const initial = [
  say(0, "a", "b", "For you."),
  { tick: 0, kind: "heard", agent: "c", as: "A", band: "clear", line: "For you." },
];
const cue = { tick: 8, kind: "wake", agent: "c", place: "shop", heardLines: ["For you."], text: "A said: “For you.”" };
const join = say(8, "c", "a", "Thanks.");
const trace = (...rows: Record<string, unknown>[]) => buildBehaviorTrace({
  worldEvents: [...initial, ...rows], simSecondsPerTick: 1, durationSec: 90,
});
const review = (...rows: Record<string, unknown>[]) => auditBehavior(trace(...rows)).review.overheard;

it("links a bystander's first return to the speaker with an earlier cue, including turn order within a second", () => {
  const after = say(8, "b", "a", "Oh.");
  expect(review(cue, join, after)).toMatchObject({ clear: 1, presented: 1, entries: [{
    speaker: "a", person: "c", addressed: "b", earlier: 0, presented: 8, t: 8, targetStart: 8, beforeTarget: true,
  }] });
  expect(review(cue, after, join).entries[0]?.beforeTarget).toBe(false);
  expect(review(join, cue).entries[0]?.spokeBack).toBe(false);
  expect(review({ ...cue, text: "" }, join).presented).toBe(0);
  for (const mod of [{ tick: 19 }, { place: "other" }, { to: "d" }])
    expect(review(cue, { ...join, ...mod }).entries[0]?.spokeBack).toBe(false);
});

it("marks other direct context in that same prompt without assuming which speech caused a response", () => {
  const actual = trace(say(5, "a", "c", "Any bags?"),
    { tick: 5, kind: "heard", agent: "c", as: "A", band: "clear", line: "Any bags?" },
    { ...cue, text: cue.text + "\nA said: “Any bags?”", heardLines: ["For you.", "Any bags?"] }, join);
  expect(auditBehavior(actual).review.overheard.entries).toMatchObject([{ alsoAddressed: true }]);
  expect(observerTimeline(actual).pairs.some(r => r.label.includes("also addressed"))).toBe(true);
});

it("checks the addressee separately from the words and rejects ungrounded directions", () => {
  const test = (toward: string, suffix: string) => {
    const t = trace({ ...cue, text: cue.text + suffix }, join);
    const receipt = t.speech[0]?.receipts?.c;
    if (!receipt) throw Error("Missing receipt");
    if (toward) Object.assign(receipt, { toward, towardName: "B" });
    return auditBehavior(t).conversation.prompts;
  };
  expect(test("b", " (to B)")).toMatchObject({ verified: 1, errors: [] });
  expect(test("b", "").errors[0]?.summary).toContain("mismatch");
  expect(test("b", " (to C)").errors[0]?.summary).toContain("mismatch");
  expect(test("c", " (to B)").errors[0]?.summary).toContain("unsupported visible");
  expect(test("", " (to B)").errors[0]?.summary).toContain("mismatch");
});

it("keeps prompt and scoring data out of the observer clips and drops late rejoinders", () => {
  const sample = trace({ ...cue, text: cue.text + "\nprivate history" }, join,
    { tick: 8, agent: "c", kind: "verb", verb: "wait", ok: true, params: { for: "secret plan" } });
  const [clip] = overheardClips(sample, auditBehavior(sample).review.overheard);
  expect(clip?.text).toMatch(/1 .*For you\.[\s\S]*2 .*Thanks\./);
  expect(clip?.text).not.toMatch(/private|secret|targetShown/);
  const late = trace({ ...cue, tick: 29 }, { ...join, tick: 29 });
  const evidence = auditBehavior(late).review.overheard;
  expect(evidence.entries[0]?.spokeBack).toBe(true);
  expect(overheardClips(late, evidence)).toEqual([]);
});
