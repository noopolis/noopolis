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
