import { expect, it } from "vitest";
import { buildBehaviorTrace, observerTimeline } from "./index.ts";
import { promptEvidence } from "./hearing-evidence.ts";
import { exchangeEvidence, repeatedExchanges } from "./repeated-exchanges.ts";

const first = "Did you ask about closing after the landlord called?";
const again = "When the landlord called, did you mention closing?";
const response = "Yes, it's closing for good.";
const moments = [
  { speaker: "m", start: 0, room: "home", text: first },
  { speaker: "j", start: 5, room: "home", text: response },
  { speaker: "m", start: 305, room: "shop", text: again },
  { speaker: "j", start: 335, room: "shop", text: "YES. IT’S CLOSING FOR GOOD!" },
];

it("finds a repeated answer to a rephrased opening after a change of room", () => {
  const check = repeatedExchanges(moments);
  expect(check.eligible).toHaveLength(2);
  expect(check).toMatchObject({ changes: 2, answerMatches: 1, links: [{ shared: ["landlord", "called", "closing"] }] });
  for (const [index, update] of [
    [0, { text: "Call landlord, landlord." }], [0, { text: "Other plans instead?" }], [2, { start: 304 }],
    [3, { start: 336 }], [3, { room: "street" }], [2, { speaker: "k" }], [3, { speaker: "k" }],
    [3, { text: "Yes, it's closing for good at 8." }],
  ] as const) {
    expect(repeatedExchanges(moments.map((v, i) => i === index ? { ...v, ...update } : v)).links).toEqual([]);
  }
  for (const text of ["Yes, it's true", "OK then", "right", "¡sí!"]) {
    expect(repeatedExchanges(moments.map(v => v.speaker === "j" ? { ...v, text } : v)).eligible).toHaveLength(0);
  }
});

it("counts one link per return, retaining a match despite intervening activity", () => {
  const check = repeatedExchanges([...moments, ...moments.map(v => ({ ...v, start: v.start + 800 }))]);
  expect(check.links.map(l => l.first.start)).toEqual([0, 305, 800]);
  expect(check.answerMatches).toBe(3);
});

const events = moments.flatMap(({ start: tick, speaker: agent, room, text }, i) => {
  const to = agent === "m" ? "j" : "m", line = "test-" + i;
  return [
    { kind: "say", tick, agent, to, place: "house", room, text, line, estimatedSpeechSec: 2 },
    { kind: "heard", tick: tick + 2, agent: to, line, band: "clear", as: agent },
    { kind: "wake", tick: tick + 2, agent: to, heardLines: [line], text: "PRIVATE\n" + agent + " said: “" + text + "”" },
  ];
});
const run = (worldEvents: Record<string, unknown>[]) => buildBehaviorTrace({ worldEvents, durationSec: 360, simSecondsPerTick: 1 });
const observe = (rows: Record<string, unknown>[]) => {
  const trace = run(rows);
  return exchangeEvidence(trace, promptEvidence(trace)).rows[0];
};

it("verifies the four separate presentations and links the openings for review", () => {
  expect(observe(events)).toMatchObject({ earlier: 0, t: 305, firstPresented: "00:00:02", answerPresented: "00:00:07",
    secondPresented: "00:05:07", replyPresented: "00:05:37" });
  const pairs = observerTimeline(run(events)).pairs.filter(r => r.label.includes("repeated reply"));
  expect(pairs).toMatchObject([{ first: { index: 0 }, last: { index: 5 }, label: expect.stringContaining("shown at 00:00:07") }]);
  expect(JSON.stringify(pairs)).not.toContain("PRIVATE");
});

it("keeps the candidate without assuming earlier exposure from an absent, late, false or ambiguous receipt", () => {
  for (const change of [
    events.filter((_, i) => i !== 5),
    events.map((e, i) => i === 5 ? { ...e, tick: 306 } : e).sort((a, b) => a.tick - b.tick),
    events.map((e, i) => i === 5 ? { ...e, text: "incorrect" } : e),
    events.map((e, i) => i === 9 ? { ...e, line: "test-1" } : e),
    events.map((e, i) => i === 3 ? { ...e, estimatedSpeechSec: 6 } : e),
    events.map((e, i) => i === 3 ? { ...e, to: "someone" } : e),
  ]) expect(observe(change)).toMatchObject({ answerPresented: null });
});

it("follows the quoted topic through successive prompts and stops before the reply is spoken again", () => {
  const text = "That landlord called again about the building.";
  const cue = [
    { tick: 400, kind: "say", line: "new", text, agent: "j", to: "m", place: "park", room: "entrance" },
    { tick: 404, kind: "heard", agent: "m", line: "new", band: "clear", as: "j" },
    { tick: 405, kind: "wake", agent: "m", heardLines: ["new"], text: "j said: “" + text + "”" },
  ];
  const reminder = { tick: 460, kind: "wake", agent: "m", text: "Remember “" + text + "” and “" + response + "”" };
  const pair = { ...reminder, tick: 500, text: reminder.text + " and “" + first + "”" };
  const check = (rows: Record<string, unknown>[]) => {
    const t = buildBehaviorTrace({ worldEvents: rows, durationSec: 800, simSecondsPerTick: 1 });
    return exchangeEvidence(t, promptEvidence(t)).returns;
  };
  const past = events.slice(0, 6);
  const again = { ...events[3], tick: 508, line: "after" };
  expect(check([...past, ...cue, reminder, pair, again, { ...pair, tick: 510 }])).toMatchObject([
    { earlier: 0, t: 500, shared: ["landlord", "called", "about"], first: "00:06:45", last: "00:08:20", prompts: 3, withAnswer: 2, withBoth: 1 },
  ]);
  expect(check([...past.slice(0, -1), ...cue, pair])).toEqual([]);
  expect(check([...past, ...cue.slice(0, 2), pair])).toEqual([]);
  expect(check([...past, ...cue, { ...reminder, agent: "j" }])).toMatchObject([{ prompts: 1, withAnswer: 0 }]);
});
