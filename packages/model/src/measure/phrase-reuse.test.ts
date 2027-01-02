import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";
import { joinedPhraseProfile, phraseReuse } from "./phrase-reuse.ts";

const text = "Can we split that open after breakfast?";
const one = { speaker: "ada", text, start: 0, room: "kitchen" };
const two = { ...one, start: 300, text: "Yes, can we split that open after breakfast?" };

it("tracks one repeat per line across rooms and small edits, separating echoes and timeouts", () => {
  expect(phraseReuse([one, { ...two, room: "study" }])).toMatchObject({ eligible: 2, rows: [{ identical: false }] });
  expect(phraseReuse([one, { ...two, text: text.toUpperCase() }]).rows).toMatchObject([{ identical: true }]);
  expect(phraseReuse([one, { ...two, speaker: "ben" }, { ...two, start: 301 }]).rows).toEqual([]);
  expect(phraseReuse([{ ...one, text: "one two three four five" }, two]).eligible).toBe(1);
  expect(phraseReuse([{ ...one, text: "one two three four five six one two three four five six" }]).rows).toEqual([]);
  expect(() => phraseReuse([two, one])).toThrow();
});

it("checks segmentation without merging across a change of speaker or a long pause", () => {
  const a = { ...one, text: "Can we split" }, b = { ...one, text: "that open after breakfast?", start: 6 };
  expect(joinedPhraseProfile([a, b, two])).toEqual({ lines: 2, eligible: 2, opportunities: 1, hits: 1, identical: 0 });
  expect(joinedPhraseProfile([a, { ...b, start: 7 }, two]).hits).toBe(0);
  expect(joinedPhraseProfile([a, { ...a, speaker: "ben" }, b, two]).hits).toBe(0);
  expect(a.text).toBe("Can we split");
});

const line = { tick: 1, kind: "say", line: "A", text, agent: "ada", place: "flat" };
const receipt = { tick: 4, kind: "heard", line: "A", band: "partial", agent: "ben", as: "Ada" };
const again = { ...line, text: two.text, line: "B", tick: 31 };
const response = { ...line, agent: "ben", text: "Sorry, what was that?", tick: 12, line: "R" };
function replay(mask: string, when = 17) {
  const trace = buildBehaviorTrace({ durationSec: 61, simSecondsPerTick: 1, worldEvents: [
    line, { ...receipt, text: mask },
    { tick: 8, kind: "wake", agent: "ben", heardLines: ["A"], text: "Ada (partly heard) said: “" + mask + "”" },
    response, { ...receipt, agent: "ada", as: "Ben", tick: 16, line: "R", band: "clear" },
    { tick: when, kind: "wake", agent: "ada", heardLines: ["R"], text: "Ben said: “Sorry, what was that?”" },
    again, { ...receipt, tick: 35, line: "B", band: "clear" },
  ].sort((a, b) => a.tick - b.tick) });
  return { trace, row: auditBehavior(trace).conversation.repeatedPhrases.rows[0] };
}

it("checks the actual six-word span and both rendered cues before a repeat", () => {
  const { trace, row } = replay("Can we split that open after ...");
  expect(row?.audience).toMatchObject([{ id: "ben", initial: "whole", shown: "00:00:08", later: "whole", returned: "00:00:12" }]);
  expect(observerTimeline(trace).pairs.some(p => p.label.includes("repeated six words"))).toBe(true);
  expect(replay("Can we split ... open after breakfast?", 35).row?.audience).toMatchObject([
    { initial: "fragment", shown: "00:00:08", returned: null }]);
  expect(replay("Can we hear this instead?").row?.audience).toMatchObject([{ initial: "unknown", shown: null, returned: null }]);
});

it("reports the opportunities to repeat even when no words match", () => {
  const different = { ...two, text: "I see a bird flying towards the tree." };
  expect(phraseReuse([one, different])).toMatchObject({ eligible: 2, opportunities: 1, spans: 3, rows: [] });
  expect(phraseReuse([one, { ...different, speaker: "b" }, { ...different, start: 301 }])).toMatchObject({
    eligible: 3, opportunities: 0, spans: 0, rows: [] });
});

it("retains a whole-line repeat when a newer near-copy shares every span", () => {
  const first = { ...one, text: "Please bring the box over here" };
  const middle = { ...first, text: "Yes, " + first.text, start: 10 };
  const later = (start: number) => phraseReuse([first, middle, { ...first, start }]).rows;
  expect(later(20)).toMatchObject([{ identical: false }, { first: { start: 0 }, identical: true }]);
  expect(later(300)[1]?.identical).toBe(true);
  expect(later(301)[1]).toMatchObject({ first: { start: 10 }, identical: false });
});
