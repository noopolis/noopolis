import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";
import { minimumPace, throughWord, wordAccess } from "./word-access.ts";

const text = "I put the bag beside the front door. Did you find my keys?";
const say = { tick: 1, kind: "say", line: "l", agent: "one", text, place: "street" };
const heard = { tick: 1, kind: "heard", line: "l", band: "partial", agent: "two", text: "I ... the bag ... Did you find my keys?" };
const wake = { tick: 2, kind: "wake", agent: "two", text: "New: someone (partly heard) said: “" + heard.text + "”" };
const trace = (...events: Record<string, unknown>[]) => buildBehaviorTrace({ durationSec: 60, simSecondsPerTick: 1,
  worldEvents: [{ tick: 0, agent: "two", place: "street", kind: "arrive" }, say, ...events] });

it("locates the last audible word even for masked passing speech with no target or audible response", () => {
  const t = trace(heard, wake, { ...wake, tick: 4 });
  expect(auditBehavior(t).conversation.wordAccess).toMatchObject({ eligible: 1, checked: 1, over300: 1, verified: 0,
    rows: [{ from: "one", agent: "two", match: "quote", band: "partial", elapsedSec: 1,
      position: 13, minimumWpm: 390, atEnd: true, addressed: false }] });
  const out = observerTimeline(t);
  expect(out.pairs.find(p => p.label.includes("unique quote only"))?.last.index).toBe(0);
  expect(out.summary.wordAccess).toEqual({ eligible: 1, checked: 1, over300: 1, verified: 0 });
  expect(JSON.stringify(out.summary.wordAccess)).not.toContain("keys");
});

it("keeps verified delivery separate from unique older quotes, and never repairs a failed ID match", () => {
  const declared = { ...wake, heardLines: ["l"] };
  expect(wordAccess(trace(heard, declared))).toMatchObject({ verified: 1, over300: 1 });
  expect(wordAccess(trace(heard, { ...declared, tick: 4 }))).toMatchObject({ verified: 1, over300: 0 });
  for (const w of [{ ...wake, heardLines: [] }, { ...wake, heardLines: ["other"] }, { ...declared, text: "keys?" },
    { ...wake, agent: "three" }, { ...wake, text: "Someone said: “" + text + "”" }]) {
    expect(wordAccess(trace(heard, w)).checked).toBe(0);
  }
  const duplicate = { ...say, line: "other" }, repeat = { ...heard, line: "other" };
  expect(wordAccess(trace(heard, duplicate, repeat, wake)).rows).toEqual([]);
  expect(wordAccess(trace(heard, duplicate, repeat, declared)).verified).toBe(1);
  expect(wordAccess(trace(heard, { ...say, tick: 2 }, declared)).rows).toEqual([]);
});

it("preserves uncertainty from masks, repeated tokens, a coarse clock or a missing clock", () => {
  expect(throughWord("Yes ... I know. Yes I do.", "... Yes ... I ...")).toBe(2);
  expect(throughWord("Yes ... I know.", "... who?")).toBeNull();
  expect(throughWord("Did you eat?", "...")).toBeNull();
  expect(throughWord("It's your book\u2014it's here!", "... book\u2014it's ...")).toBe(4);
  expect(minimumPace(10, 1, 1)).toBe(300);
  expect(minimumPace(10, 0, 5)).toBe(120);
  expect(minimumPace(10, 1, undefined)).toBeNull();
  const missing = trace(heard, wake);
  delete missing.simSecondsPerTick;
  expect(wordAccess(missing)).toMatchObject({ checked: 0, over300: 0 });
});

it("excludes partial speech that does not reach the late phrase from the early-ending count", () => {
  const early = { ...heard, text: "I put the bag ..." };
  const w = { ...wake, text: "Someone (partly heard) said: “" + early.text + "”", heardLines: ["l"] };
  const t = trace(early, w);
  expect(wordAccess(t)).toMatchObject({ over240: 0, checked: 1, rows: [{ position: 4, fullLength: 13, atEnd: false }] });
  expect(wordAccess(trace({ ...early, band: "gist" }, w)).checked).toBe(0);
});
