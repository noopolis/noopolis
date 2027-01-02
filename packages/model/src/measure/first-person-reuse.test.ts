import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";
import { firstPersonCounts } from "./first-person-reuse.ts";

const first = { start: 0, speaker: "a", room: "flat", text: "After this I'll be at the market soon." };
const next = { ...first, speaker: "b", start: 300, text: "I will be at the market quickly. I'll be at the market by noon." };

it("links future wording across speakers once per line and separates a return to the speaker's own words", () => {
  expect(firstPersonCounts([first, next])).toEqual({ eligible: 2, opportunities: 1, matches: 1, fresh: 1 });
  expect(firstPersonCounts([first, { ...next, start: 200 }, { ...first, start: 300 }])).toMatchObject({ matches: 2, fresh: 1 });
  expect(firstPersonCounts([first, { ...next, start: 200 }, { ...first, start: 301 }])).toMatchObject({ matches: 2, fresh: 2 });
  expect(firstPersonCounts([first, { ...next, text: "I’ll be at the library." }])).toMatchObject({ opportunities: 1, matches: 0 });
  for (const patch of [{ room: "shop" }, { start: 301 }, { start: 0 }, { speaker: "a" }, { speaker: "" }])
    expect(firstPersonCounts([first, { ...next, ...patch }])).toMatchObject({ matches: 0, opportunities: 0 });
  for (const text of ["I'll be at the.", "He’ll be at the market.", "I’ll be at. The market!", "I'll be at … the market.", "ill be at the market"])
    expect(firstPersonCounts([first, { ...next, text }])).toMatchObject({ eligible: 1, matches: 0 });
  expect(() => firstPersonCounts([next, first])).toThrow();
});

const source = { kind: "say", agent: "a", tick: 0, text: first.text, line: "one", place: "flat", room: "study" };
const other = { ...source, agent: "b", tick: 40, text: next.text, line: "two", room: "hall" };
const inspect = (...events: Record<string, unknown>[]) => {
  const trace = buildBehaviorTrace({ worldEvents: events, durationSec: 350, simSecondsPerTick: 1 });
  return { trace, result: auditBehavior(trace).conversation.sharedWording.firstPerson };
};

it("requires the original first person and contiguous following words in one verified receipt", () => {
  const heard = (text: string) => ({ kind: "heard", agent: "b", as: "A", band: "partial", tick: 7, line: "one", text });
  const shown = (text: string) => ({ kind: "wake", agent: "b", tick: 40, heardLines: ["one"], text: "A (partly heard) said: “" + text + "”" });
  const full = "... I'll be at the market ...";
  const { trace, result } = inspect(source, heard(full), shown(full), other);
  expect(result.summary).toMatchObject({ matches: 1, freshShown: 1 });
  const timeline = observerTimeline(trace);
  expect(timeline.summary.continuity.firstPerson).toEqual(result.summary);
  expect(timeline.pairs.some(p => p.label.includes("first-person future wording"))).toBe(true);
  for (const text of ["... be at the market ...", "... I'll be ... the market ..."]) {
    expect(inspect(source, heard(text), shown(text), other).result.summary).toMatchObject({ matches: 1, whole: 0 });
  }
  for (const events of [[other, shown(full)], [other], [shown(full), { ...source, tick: 40 }, other]])
    expect(inspect(source, heard(full), ...events).result.summary.whole).toBe(0);
  expect(inspect(source, { ...other, place: "different" }).result.summary.matches).toBe(0);
  expect(inspect(source, { ...other, kind: "phone" }).result.summary.eligible).toBe(1);
});

it("never combines separate rooms or missing locations to assert a heard proposal", () => {
  const fragment = { ...source, tick: 1, line: "split", text: "the market tomorrow." };
  for (const room of ["study", "hall", ""]) {
    const result = inspect({ ...source, text: "I'll be at" }, { ...fragment, room }, other).result;
    expect(result.summary.matches).toBe(0);
    expect(result.summary.joined.matches).toBe(room === "study" ? 1 : 0);
  }
});

it("keeps an optional verb and object comparison separate from exact wording", () => {
  const pair = (text: string, reply: string) => [{ ...first, text }, { ...next, text: reply }];
  const items = pair("I'll grab some eggs and milk.", "I will grab the milk and bread.");
  expect(firstPersonCounts(items).matches).toBe(0);
  expect(firstPersonCounts(items, "work").matches).toBe(1);
  expect(firstPersonCounts(pair("I’ll check on the kettle.", "I'll check the kettle now."), "work").matches).toBe(1);
  expect(firstPersonCounts(pair("I'll pick up flour.", "I'll pick up more flour."), "work").matches).toBe(1);
  for (const [a, b] of [["I'll grab bread.", "I'll check the bread."], ["I'll check it.", "I'll check it tomorrow."],
    ["I'll be ready after breakfast.", "I’ll be ready after breakfast."], ["I’ll grab milk and check the list.", "I'll grab the list."],
    ["I’ll pick a book.", "I'll pick up a book."], ["I’ll make sure she’s ready.", "I’ll make sure you’re ready."]] as const)
    expect(firstPersonCounts(pair(a, b), "work").matches).toBe(0);
});

it("does not attribute a masked new phrase to a different visible match on the same line", () => {
  const previous = { ...source, agent: "b", line: "zero", text: "I'll wash the red cups." };
  const text = "I'll wash the red cups. I'll bring the green plates.";
  const mask = "I'll wash the red cups. ...";
  const { result } = inspect(previous, { ...source, text, tick: 3 },
    { kind: "heard", agent: "b", as: "A", band: "partial", tick: 23, line: "one", text: mask },
    { kind: "wake", agent: "b", tick: 32, heardLines: ["one"], text: "A (partly heard) said: “" + mask + "”" },
    { ...other, text });
  expect(result.summary).toMatchObject({ matches: 2, fresh: 2, whole: 1, freshShown: 0 });
  expect(result.rows.at(-1)).toMatchObject({ agent: "b", fresh: true, whole: true, freshShown: false });
});

it("requires a verified span including the verb for a second item on a list", () => {
  const earlier = { ...source, text: "Okay, I'll grab the milk and eggs today." };
  for (const mask of ["... I'll grab the milk and eggs ...", "... I'll ... eggs today.", "... the milk and eggs today."]) {
    const { trace } = inspect(earlier,
      { kind: "heard", agent: "b", as: "A", band: "partial", tick: 7, line: "one", text: mask },
      { kind: "wake", agent: "b", tick: 8, heardLines: ["one"], text: "A (partly heard) said: “" + mask + "”" },
      { ...other, text: "I will grab some eggs tomorrow." });
    const t = observerTimeline(trace);
    expect(t.summary.continuity.sameWork).toMatchObject({ matches: 1, freshShown: mask.includes("grab") ? 1 : 0 });
    expect(t.summary.continuity.firstPerson.matches).toBe(0);
    expect(t.pairs.some(p => p.label.includes("same verb and object word"))).toBe(true);
  }
});
