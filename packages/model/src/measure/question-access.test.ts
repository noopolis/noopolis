import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";
import { questionParts } from "./question-access.ts";

const question = "Okay Dad! Are the keys here? My shoes are by the door.";
const event = (tick: number, kind: string, details: Record<string, unknown> = {}) =>
  ({ tick, kind, place: "flat", agent: "dad", ...details });
const ask = event(1, "say", { agent: "kid", line: "one", text: question });
function scene(caught: string, shown = caught, called = true, duplicate = false) {
  const cue = { heardLines: ["one"], text: "private. Kid (partly heard) said: “" + shown + "”" };
  return buildBehaviorTrace({ durationSec: 50, simSecondsPerTick: 1, worldEvents: [
    event(0, "arrive"), ask, ...(duplicate ? [ask] : []), event(3, "heard", { line: "one", band: "partial", as: "Kid", text: caught, called }),
    event(5, "wake", cue), event(11, "wake", cue),
  ] });
}

it("distinguishes a whole question from a missing ending and a missing clause in a verified partial line", () => {
  for (const [caught, access, certain, marker] of [
    ["... Are the keys here? ...", "whole", 4, "present"],
    ["Okay Dad! Are the keys ... shoes ...", "fragment", 3, "absent"],
    ["Okay Dad! ... shoes are by the door.", "absent", 0, "absent"],
  ] as const) {
    const t = scene(caught), { questionAccess, questionWindows } = auditBehavior(t).conversation;
    expect(questionAccess.rows).toMatchObject([{ clock: "00:00:01", shown: "00:00:05", part: 1, access, marker, certain, words: 4 }]);
    expect(questionAccess.summary.directed).toMatchObject({ partial: 1, [access]: 1 });
    expect(questionWindows).toEqual([]);
    const report = observerTimeline(t);
    expect(report.summary.continuity.questionAccess).toEqual(questionAccess.summary);
    expect(report.pairs.some(p => p.label.includes(certain + "/4 words certain"))).toBe(true);
    expect(JSON.stringify([questionAccess, report])).not.toContain("private");
  }
});

it("does not invent a recipient, count an unverified cue or borrow from a repeated line identifier", () => {
  const caught = "Okay Dad! ... the door.";
  const report = auditBehavior(scene(caught, caught, false)).conversation.questionAccess;
  expect(report.summary.others.ambiguous).toBe(1); // "the" also occurs in the question.
  expect(auditBehavior(scene("Okay Dad! ... door.", "Okay Dad! ... door.", false)).conversation.questionAccess.summary.others.absent).toBe(1);
  expect(report.summary.directed.presented).toBe(0);
  for (const t of [scene(caught, question), scene("wrong words?"), scene(caught, caught, true, true)])
    expect(auditBehavior(t).conversation.questionAccess.rows).toHaveLength(0);
});

it("keeps question parts and the marker separate, and respects an interrupted prefix", () => {
  expect(questionParts("Well, ¿dónde estás? You there ？", "... estás? You there ...")).toMatchObject([
    { part: 1, words: 2, certain: 1, access: "fragment", marker: "present" },
    { part: 2, words: 2, certain: 2, access: "whole", marker: "absent" },
  ]);
  expect(questionParts("Mira here. Mira there?", "Mira ...")[0]?.access).toBe("ambiguous");
  expect(questionParts("Mira here. Mira there?", "Mira ...", 2)[0]?.access).toBe("absent");
  expect(questionParts("Mira here. Mira there?", "Mira there?", 2)).toEqual([]);
  expect(questionParts("Really?", "...")).toEqual([]);
});

it("agrees with exhaustive alignments when any of six repeated tokens could be lost", () => {
  const indices = [0, 1, 2, 3, 4, 5];
  let cases = 0;
  for (let names = 0; names < 64; names++) {
    const words = indices.map(i => (names >> i) & 1 ? "Pat" : "Lee");
    const text = words.slice(0, 2).join(" ") + " . " + words.slice(2, 5).join(" ") + " ? " + words[5];
    const grouped = new Map<string, number[]>();
    for (let mask = 1; mask < 64; mask++) {
      const heard = words.filter((_, i) => (mask >> i) & 1).join(" ");
      const matches = grouped.get(heard) ?? [];
      matches.push(mask);
      grouped.set(heard, matches);
    }
    for (const [heard, matches] of grouped) {
      const q = [2, 3, 4], part = questionParts(text, heard)[0];
      const certain = q.filter(i => matches.every(mask => (mask >> i) & 1)).length;
      const possible = q.filter(i => matches.some(mask => (mask >> i) & 1)).length;
      expect([part?.certain, part?.possible]).toEqual([certain, possible]);
      cases += matches.length;
    }
  }
  expect(cases).toBe(4032);
});
