import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";
import { ownWorkCounts } from "./repeated-work.ts";

const first = { speaker: "ada", start: 0, room: "flat", text: "I’ll check on the kettle." };
const last = { ...first, start: 300, room: "hall", text: "Okay. I will check that kettle later." };

it("keeps changes of phrasing, room and explicit audience separate from a six-word repeat", () => {
  expect(ownWorkCounts([first, last])).toEqual({ eligible: 2, opportunities: 1, matches: 1, additional: 1, thirdOrLater: 0 });
  for (const patch of [{ start: 0 }, { start: 301 }, { speaker: "" }, { speaker: "ben" }, { text: "I’d check the kettle." },
    { text: "I will check on that." }, { text: "I will check the fridge." }, { text: "I will close the kettle." }]) {
    expect(ownWorkCounts([first, { ...last, ...patch }]).matches).toBe(0);
  }
  const line = { ...first, text: "I'll check the kettle over here today." };
  expect(ownWorkCounts([line, { ...line, start: 1 }])).toMatchObject({ matches: 1, additional: 0 });
  expect(() => ownWorkCounts([last, first])).toThrow();
});

it("does not add apples and pears or count two jobs from a single turn twice", () => {
  const a = { ...first, text: "I'll grab apples." }, b = { ...first, text: "I'll grab pears.", start: 2 };
  const both = { ...first, start: 3, text: "I'll grab apples and pears. I'll grab the apples." };
  expect(ownWorkCounts([a, b, both])).toMatchObject({ opportunities: 2, matches: 1, thirdOrLater: 0 });
  expect(ownWorkCounts([a, b, both, { ...both, start: 4 }])).toMatchObject({ matches: 2, thirdOrLater: 1 });
});

const one = { kind: "say", line: "A", tick: 1, agent: "ada", place: "flat", to: "ben", text: first.text };
const two = { ...one, line: "B", tick: 30, to: "jay", text: last.text };
const receipt = { tick: 5, kind: "heard", line: "A", band: "partial", agent: "ben", as: "Ada" };
const work = { ...one, kind: "used", tick: 17, room: "study", action: "read", thing: "book", taskId: "a", durationSec: 180 };
const replay = (...worldEvents: Record<string, unknown>[]) => {
  const trace = buildBehaviorTrace({ worldEvents, durationSec: 100, simSecondsPerTick: 1 });
  return { timeline: observerTimeline(trace), ...auditBehavior(trace).conversation.repeatedWork };
};
const observed = (words: string, when = 8, extra: Record<string, unknown>[] = []) => replay(...[
  one, { ...receipt, text: words },
  { kind: "wake", tick: when, agent: "ben", heardLines: ["A"], text: "Ada (partly heard) said: “" + words + "”" },
  work, two, { ...receipt, tick: 36, line: "B", band: "clear" }, ...extra,
].sort((a, b) => Number(a.tick) - Number(b.tick)));

it("checks the specific spans and the earlier prompt even when the named listener changes", () => {
  const result = observed(first.text);
  expect(result.rows[0]).toMatchObject({ task: true, target: "changed", heard: ["ben"], shown: ["ben"], mentions: 2 });
  expect(result.timeline.summary.continuity.repeatedWork).toEqual(result.summary);
  expect(observed(first.text, 40).summary).toMatchObject({ common: 1, shown: 0 });
  for (const words of ["… check on the kettle.", "I’ll check ... the kettle."]) {
    expect(observed(words).summary).toMatchObject({ matches: 1, common: 0, shown: 0 });
  }
  expect(replay(one, { ...work, agent: "jay" }, { ...two, to: "ben" }).rows[0]).toMatchObject({ task: false, target: "same" });
  expect(replay(one, { ...two, to: "" }).rows[0]?.target).toBe("unknown");
});

it("shows each original span once and never links private messages or duplicate identifiers", () => {
  const report = replay(one, two);
  const quotes = report.timeline.pairs.find(r => r.wording?.future)?.wording;
  if (!quotes) throw Error("No comparison");
  const marked = (q: typeof quotes.first) => q.spans.map(s => q.text.slice(s.start, s.end));
  expect(marked(quotes.first)).toEqual(["I’ll check on the kettle"]);
  expect(marked(quotes.last)).toEqual(["I will check that kettle"]);
  for (const kind of ["post", "phone", "wake"]) expect(replay(one, { ...two, kind }).summary.matches).toBe(0);
  const dup = observed(first.text, 8, [{ ...two, tick: 60, text: "Something else." }]);
  expect(dup.rows[0]).toMatchObject({ line: null, heard: [], shown: [] });
  expect(dup.timeline.pairs.some(p => p.wording?.future)).toBe(false);
});
