import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";
import { pairCounts, pairedRepetition } from "./paired-repetition.ts";

const a = { speaker: "m", room: "den", start: 0, text: "I’ll see you after lunch." };
const b = { speaker: "j", room: "den", start: 5, text: "All right, see you later." };
const c = { ...a, start: 240, text: "Well, I'll see you after lunch." };
const d = { ...b, start: 245 };
const moments = [a, b, c, d];

it("requires both speakers' own wording, room and order, with repeated openings at most 300 seconds apart", () => {
  expect(pairCounts(moments)).toEqual({ eligible: 2, changes: 2, opportunities: 1, hits: 1, exact: 0, afterMinute: 1, afterMinuteHits: 1 });
  expect(pairCounts([a, b, { ...a, start: 300 }, { ...b, start: 330 }]).exact).toBe(1);
  for (const [index, change] of [
    [0, { room: "porch" }], [1, { speaker: "p" }], [2, { text: b.text }], [2, { text: "I will indeed." }],
    [3, { text: "It might be cold." }], [3, { start: 271 }], [3, { speaker: "m" }], [3, { room: "cellar" }],
  ] as const) expect(pairCounts(moments.map((m, i) => index === i ? { ...m, ...change } : m)).hits).toBe(0);
  expect(pairCounts([a, b, { ...a, start: 301 }, { ...b, start: 306 }]).opportunities).toBe(0);
  expect(() => pairedRepetition([c, a])).toThrow();
});

it("counts an opportunity before looking at words, and keeps a previous local onset separate from the matched exchange", () => {
  const interposed = { ...a, speaker: "p", start: 194, text: "Hi" };
  expect(pairCounts([a, b, interposed, c, d])).toMatchObject({ hits: 1, afterMinuteHits: 0, afterMinute: 0 });
  expect(pairCounts([a, b, { ...interposed, room: "kitchen" }, c, d])).toMatchObject({ hits: 1, afterMinute: 1 });
  expect(pairCounts([a, b, { ...c, text: "Does this look familiar?" }, d])).toMatchObject({ hits: 0, opportunities: 1 });
  expect(pairCounts([a, b, c, { ...interposed, start: 242 }, d]).hits).toBe(0);
  const repeated = pairedRepetition([...moments, { ...a, start: 255 }, { ...b, start: 260 }]);
  expect(repeated.rows.at(-1)).toMatchObject({ first: a, second: b, exact: true });
});

const events = moments.flatMap(({ start: tick, speaker: agent, room, text }, i) => {
  const to = agent === "m" ? "j" : "m", line = "test-" + i;
  return [
    { kind: "say", tick, agent, place: "home", room, text, line, estimatedSpeechSec: 2 },
    { kind: "heard", tick: tick + 2, agent: to, line, band: "clear", as: agent },
    { kind: "wake", tick: tick + 2, agent: to, heardLines: [line], text: "PRIVATE\n" + agent + " said: “" + text + "”" },
  ];
});
const run = (worldEvents: Record<string, unknown>[]) => buildBehaviorTrace({ worldEvents, durationSec: 300, simSecondsPerTick: 1 });

it("proves the intervening cues separately, even when people were speaking to the room", () => {
  const linked = (rows: Record<string, unknown>[]) => auditBehavior(run(rows)).conversation.repeatedPairs.rows[0];
  expect(linked(events)).toMatchObject({ allShown: true, gap: 235, cues: ["00:00:02", "00:00:07", "00:04:02"] });
  const missing = events.filter((_, i) => i !== 5);
  expect(linked(missing)).toMatchObject({ allShown: false, cues: ["00:00:02", null, "00:04:02"] });
  expect(linked(events.map((e, i) => i === 5 ? { ...e, text: "PRIVATE" } : e))?.allShown).toBe(false);
  const later = events.slice();
  const postponed = later.splice(2, 1)[0];
  if (!postponed) throw Error("missing prompt");
  later.splice(3, 0, { ...postponed, tick: 5 });
  expect(linked(later)?.cues[0]).toBeNull();
  const report = observerTimeline(run(events));
  expect(report.summary.continuity.pairs).toMatchObject({ hits: 1, opportunities: 1, shown: 1 });
  expect(report.pairs.some(p => p.label.includes("both reused wording"))).toBe(true);
  expect(JSON.stringify(report)).not.toContain("PRIVATE");
});
