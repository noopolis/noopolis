import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";
import { crossSpeakerPhrases, sharedCounts } from "./shared-wording.ts";

const text = "Please give me the red book after breakfast.";
const a = { speaker: "ada", room: "room", start: 0, text };
const b = { ...a, speaker: "ben", start: 30, text: "Yes! " + text };
const c = { ...a, speaker: "cleo", start: 30, text: text.toUpperCase() };

it("counts opportunities from a different speaker within 30s and treats simultaneous starts separately", () => {
  expect(sharedCounts([a, b, c])).toEqual({ eligible: 3, opportunities: 2, simultaneous: 1, hits: 2, identical: 1 });
  expect(sharedCounts([a, b, c])).toEqual(sharedCounts([a, c, b]));
  for (const other of [{ ...b, speaker: "ada" }, { ...b, start: 31 }, { ...b, room: "street" }, { ...b, start: 0 },
    { ...b, text: "Give me the red book" }, { ...b, speaker: "" }])
    expect(sharedCounts([a, other])).toMatchObject({ opportunities: 0, hits: 0 });
  expect(sharedCounts([a, { ...b, text: "Could I have the book now?" }])).toMatchObject({ opportunities: 1, hits: 0 });
  expect(() => crossSpeakerPhrases([b, a])).toThrow();
});

it("retains earlier matches when a more recent voice also used the phrase", () => {
  const latest = { ...c, start: 30 };
  const r = crossSpeakerPhrases([a, { ...b, start: 21 }, { ...c, start: 23 }, latest]);
  expect(r.rows.at(-1)?.matches.map(m => [m.first.speaker, m.identical])).toEqual([["ada", true], ["ben", false]]);
});

function replay(mask: string, at = 6, on = 7, where = "flat", room = "kitchen") {
  const line = { tick: 1, kind: "say", agent: "ada", line: "a", place: "flat", room: "kitchen", text };
  const trace = buildBehaviorTrace({ durationSec: 40, simSecondsPerTick: 1, worldEvents: [
    line, { tick: 5, kind: "heard", agent: "ben", as: "Ada", line: "a", band: "partial", text: mask },
    { tick: at, kind: "wake", agent: "ben", heardLines: ["a"], text: "Ada (partly heard) said: “" + mask + "”" },
    { ...line, tick: on, agent: "ben", line: "b", place: where, room },
  ].sort((x, y) => x.tick - y.tick) });
  return { trace, shared: auditBehavior(trace).conversation.sharedWording };
}

it("links only the shared span present in a verified earlier cue and keeps raw wording private", () => {
  const mask = "... me the red book after breakfast.";
  const { trace, shared } = replay(mask, 7, 7);
  expect(shared.rows).toMatchObject([{ agent: "ben", shown: true, identical: true, sources: [{ agent: "ada", shown: "00:00:07" }] }]);
  expect(JSON.stringify(shared)).not.toContain("red book");
  expect(observerTimeline(trace).pairs.some(p => p.label.includes("shared words shown at 00:00:07"))).toBe(true);
  expect(replay(mask, 8).shared.rows[0]?.shown).toBe(false);
  expect(replay("Please give me ... red book after breakfast.").shared.rows[0]?.shown).toBe(false);
  expect(replay("I was never shown these six words").shared.rows[0]?.shown).toBe(false);
  expect(replay(mask, 6, 7, "upstairs").shared.opportunities).toBe(0);
  expect(replay(mask, 6, 7, "flat", "bathroom").shared.opportunities).toBe(0);
});

it("follows verified speech between zones when the named recipient got no words", () => {
  const observe = (at: number, received = true, joined = false) => {
    const trace = buildBehaviorTrace({ durationSec: 40, simSecondsPerTick: 1, worldEvents: [
      { tick: 1, kind: "say", agent: "ada", text, place: "market", room: "entrance", to: "ben", line: "a" },
      ...(received ? [{ tick: 5, kind: "heard", band: "clear", agent: "cleo", line: "a", text, as: "Ada", called: joined }] : []),
      { tick: 6, kind: "wake", agent: "cleo", heardLines: ["a"], text: "Ada said: “" + text + "”" },
      { tick: at, kind: "say", agent: "cleo", place: "market", room: "counter", line: "b", text },
    ] });
    return { trace, report: auditBehavior(trace).conversation.sharedWording };
  };
  const { trace, report } = observe(31);
  expect(report.opportunities).toBe(0);
  expect(report.heard).toMatchObject({ eligible: 2, opportunities: 1, hits: 1, identical: 1, across: 1, thirdParty: 1,
    rows: [{ agent: "cleo", sources: [{ agent: "ada", other: "ben", targetBand: "no receipt", shown: "00:00:06" }] }] });
  expect(observerTimeline(trace).pairs.some(p => p.label.includes("addressed to ben · no receipt"))).toBe(true);
  expect(observe(32).report.heard.opportunities).toBe(0);
  expect(observe(31, false).report.heard.opportunities).toBe(0);
  expect(observe(31, true, true).report.heard.thirdParty).toBe(0);
  expect(replay("... me the red book after breakfast.", 8, 7).shared.heard.hits).toBe(0);
  expect(replay("Please give me ... red book after breakfast.").shared.heard.hits).toBe(0);
  expect(replay("... me the red book after breakfast.").shared.heard.hits).toBe(1);
});
