import { expect, it } from "vitest";
import { buildBehaviorTrace, observerTimeline } from "./index.ts";
import { promptEvidence } from "./hearing-evidence.ts";
import { repeatedDetails, spokenDetails } from "./spoken-details.ts";

const spoken = "Thick tape, please.";
const at = (tick: number, kind: string, data: Record<string, unknown>) => ({ tick, kind, place: "home", room: "kitchen", ...data });
const source = at(0, "say", { agent: "a", to: "b", line: "1", text: spoken, estimatedSpeechSec: 2 });
const hear = at(2, "heard", { agent: "b", line: "1", band: "clear", as: "Anna" });
const cue = at(3, "wake", { agent: "b", heardLines: ["1"], text: "Private thought\nAnna said: “Thick tape, please.”" });
const later = at(30, "say", { place: "shop", agent: "b", to: "c", line: "2", text: "Any thick tape?" });
const build = (...worldEvents: Record<string, unknown>[]) => buildBehaviorTrace({ worldEvents, simSecondsPerTick: 1, durationSec: 1810 });
const check = (...rows: Record<string, unknown>[]) => {
  const t = build(...rows);
  return repeatedDetails(t, promptEvidence(t));
};

it("selects adjacent whole words once, including common expressions and accented letters", () => {
  expect([...spokenDetails("BUEN\tDÍA. BUENOS   DÍAS. Buenos días! Maybe later?")]).toEqual(["buenos días", "maybe later"]);
  for (const text of ["tape tape", "tape, please", "thick ... tape", "will this2", "we'll have", "sugar-free bread", "phone’s okay"]) {
    expect([...spokenDetails(text)]).toEqual([]);
  }
});

it("distinguishes a new utterance from proof the next person received its wording", () => {
  const start = [source, hear, cue, later];
  expect(check(...start)).toMatchObject({ delivered: 1, distinct: 1, withLaterAddress: 1,
    links: [{ detail: "thick tape", from: "a", via: "b", to: "c", elapsedSec: 30, samePlace: false, presentedAgain: null }] });
  const events = [...start,
    at(31, "heard", { agent: "c", line: "2", as: "Brian", band: "clear" }),
    at(32, "wake", { agent: "c", heardLines: ["2"], text: "Brian said: “Any thick tape?”" }),
    { ...later, tick: 50, line: "3" },
  ];
  expect(check(...events).links.map(x => x.presentedAgain)).toEqual(["00:00:32"]);
  const linked = observerTimeline(build(...events)).pairs.filter(p => p.label.includes("thick tape"));
  expect(linked).toMatchObject([{ first: { clock: "00:00:00" }, last: { clock: "00:00:30" } }]);
  expect(JSON.stringify(linked)).not.toContain("Private");
});

it("retains the denominator for a changed phrase and ignores absent or ineligible windows", () => {
  expect(check(source, hear, cue, { ...later, text: "Any thin tape?" })).toMatchObject({ withLaterAddress: 1, links: [] });
  for (const delta of [{ tick: 29 }, { tick: 1801 }, { agent: "a" }, { agent: "d" }, { to: "" }, { to: "a" }, { to: "b" }]) {
    expect(check(source, hear, cue, { ...later, ...delta })).toMatchObject({ withLaterAddress: 0, links: [] });
  }
  expect(check(source, hear, cue, { ...later, tick: 1800 }).links).toHaveLength(1);
});

it("requires the exact pair to survive masking, timing, attribution and presentation", () => {
  const partial = { ...hear, band: "partial", text: "... tape, please." };
  const partialCue = { ...cue, text: "Anna (partly heard) said: “... tape, please.”" };
  for (const early of [[source, hear], [source, partial, partialCue], [source, hear, { ...cue, text: "Anna said: “Thin tape.”" }],
    [{ ...source, estimatedSpeechSec: 4 }, hear, cue], [source, hear, cue, { ...source, tick: 5 }],
    [source, { ...hear, agent: "c" }, { ...cue, agent: "c" }], [{ ...source, to: "" }, hear, cue]]) {
    expect(check(...early, later)).toMatchObject({ delivered: 0, links: [] });
  }
  expect(check(source, { ...partial, text: "Thick tape, ..." },
    { ...cue, text: "Anna (partly heard) said: “Thick tape, ...”" }, later).links).toHaveLength(1);
  expect(check(source, hear, later, { ...cue, tick: 30 })).toMatchObject({ delivered: 1, withLaterAddress: 0, links: [] });
  expect(check(source, hear, { ...cue, tick: 30 }, later).links).toHaveLength(1);
});

it("anchors each phrase to its first appearance even when the first speaker was alone", () => {
  expect(check({ ...source, line: "0", agent: "c", to: "" }, source, hear, cue, later))
    .toMatchObject({ distinct: 1, delivered: 0, links: [] });
});
