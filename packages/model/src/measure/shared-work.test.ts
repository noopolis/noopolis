import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";
import { sharedWorkCounts } from "./shared-work.ts";

const a = { room: "den", start: 0, speaker: "ada", text: "I'll get the notebook." };
const b = { ...a, speaker: "ben", start: 300, text: "Fine, I will get that notebook." };

it("distinguishes two singular futures from a joint proposal, preserving the original room and timing", () => {
  expect(sharedWorkCounts([a, b])).toEqual({ eligible: 2, opportunities: 1, matches: 1, personal: 1 });
  for (const text of ["Let's get the notebook.", "We will get a notebook.", "While I get the notebook, go outside."])
    expect(sharedWorkCounts([a, { ...b, text }])).toMatchObject({ matches: 1, personal: 0 });
  for (const patch of [{ room: "next" }, { room: "" }, { speaker: "ada" }, { start: 0 }, { start: 301 },
    { text: "I'll get the notebook cover." }, { text: "I won't get that notebook." }, { text: "I'll check the notebook." }])
    expect(sharedWorkCounts([a, { ...b, ...patch }]).matches).toBe(0);
  expect(() => sharedWorkCounts([b, a])).toThrow();
});

it("selects the last matching line before checking for personal offers, and counts the pair only once", () => {
  expect(sharedWorkCounts([a, { ...a, start: 1, text: "Let's get the notebook." }, b]))
    .toEqual({ eligible: 3, opportunities: 1, matches: 1, personal: 0 });
  expect(sharedWorkCounts([a, { ...b, start: 200, text: "I’ll start getting a notebook." },
    { ...a, start: 245, text: "I’ll get the notebook and bring milk." }, { ...b, text: "I’ll bring milk and get the notebook." }]))
    .toEqual({ eligible: 4, opportunities: 3, matches: 3, personal: 3 });
});

const first = { agent: "ada", line: "A", tick: 1, kind: "say", place: "flat", room: "den",
  text: "Let's get the notebook. I’ll check the kettle." };
const second = { ...first, agent: "ben", line: "B", tick: 30, text: "I will check that kettle and get the notebook." };
const receipt = { tick: 10, agent: "ben", line: "A", kind: "heard", as: "Ada", band: "partial" };
const read = (words: string, tick = 12, extra: Record<string, unknown>[] = []) => {
  const worldEvents = [first, { ...receipt, text: words }, { agent: "ben", kind: "wake", tick, heardLines: ["A"],
    text: "Ada (partly heard) said: “" + words + "”" }, second, ...extra];
  worldEvents.sort((x, y) => Number(x.tick) - Number(y.tick));
  const trace = buildBehaviorTrace({ worldEvents, simSecondsPerTick: 1, durationSec: 90 });
  return { ...auditBehavior(trace).conversation.sharedWording.actionPhrase, timeline: observerTimeline(trace) };
};
const phrase = "I’ll check the kettle.";

it("checks the earlier subject and object in the second speaker's input before the offer", () => {
  const result = read(phrase);
  expect(result.summary).toMatchObject({ personal: 1, personalShown: 1, alreadyOffered: 0 });
  expect(result.timeline.summary.continuity.sharedWork).toEqual(result.summary);
  expect(result.rows[0]).toMatchObject({ from: "ada", agent: "ben", source: "A", line: "B", heard: true, shown: true });
  for (const words of ["Let's get the notebook.", "check the kettle.", "I’ll check … the kettle."])
    expect(read(words).rows[0]).toMatchObject({ heard: false, shown: false });
  expect(read(phrase, 40).rows[0]).toMatchObject({ heard: true, shown: false });
  expect(read(phrase, 12, [{ ...first, tick: 60, text: "A duplicate ID." }]).rows[0])
    .toMatchObject({ source: null, heard: false, shown: false });
  const again = read(phrase, 12, [{ ...second, tick: 60, line: "C" }]);
  expect(again.summary.alreadyOffered).toBe(1);
  const quotes = result.timeline.pairs.find(r => r.label.includes("two personal offers"))?.wording;
  expect(quotes?.first.line).toBe("A");
  expect(quotes?.last.line).toBe("B");
});
