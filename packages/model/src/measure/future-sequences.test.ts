import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";
import { futureCounts, futureCues } from "./future-sequences.ts";
import { joinedContributions } from "./phrase-reuse.ts";

const a = { speaker: "m", room: "den", start: 0, text: "I’ll bring the glasses." };
const b = { ...a, speaker: "j", start: 5, text: "Yeah, we can sit outside." };
const c = { ...a, start: 15, text: "Let's get some chairs." };

it("keeps a conventional opening distinct from future wording", () => {
  expect(futureCues("All right, I’m going to find it.")).toEqual({ opening: true, future: true });
  expect(futureCues("SURE, I WILL.")).toEqual({ opening: true, future: false });
  expect(futureCues("Surely we'll see it later.")).toEqual({ opening: false, future: true });
  for (const text of ["I will not do that.", "We can't do this.", "She'll come.", "Well then.", "We can’t.", "I’ll never.", "Don't forget the key."])
    expect(futureCues(text).future).toBe(false);
});

it("counts each eligible triple and merges overlapping ones only in the review list", () => {
  expect(futureCounts([a, b, c, { ...b, start: 45 }])).toMatchObject({
    lines: 4, futures: 4, both: 2, openings: 2, opportunities: 2, triples: 2, runs: 1, longest: 4,
  });
  expect(futureCounts([a, b, { ...c, start: 36 }]).opportunities).toBe(0);
  expect(futureCounts([a, { ...b, speaker: a.speaker }, c]).triples).toBe(0);
  expect(futureCounts([a, { ...b, room: "garden" }, c]).triples).toBe(0);
  expect(futureCounts([a, { ...b, text: "OK" }, c])).toMatchObject({ opportunities: 1, triples: 0 });
  const withAside = [a, b, { ...b, start: 6, text: "There." }, c];
  expect(futureCounts(withAside).runs).toBe(0);
  expect(futureCounts(joinedContributions(withAside)).runs).toBe(1);
  expect(futureCounts([a, b, { ...b, room: "garden", start: 7 }, c]).runs).toBe(1);
  expect(() => futureCounts([c, a])).toThrow();
});

const speech = [a, b, c].flatMap(({ speaker: agent, start: tick, room, text }, i) => {
  const to = agent === "m" ? "j" : "m", line = "line" + i;
  return [
    { kind: "say", agent, tick, text, room, place: "home", line, estimatedSpeechSec: 2 },
    { kind: "heard", agent: to, tick: tick + 2, line, as: agent, band: "clear" },
    { kind: "wake", agent: to, tick: tick + 2, heardLines: [line], text: "PRIVATE\n" + agent + " said: “" + text + "”" },
  ];
});
const read = (worldEvents: Record<string, unknown>[]) =>
  buildBehaviorTrace({ worldEvents, durationSec: 30, simSecondsPerTick: 1 });

it("checks clear word access in event order and keeps unsuccessful attempts separate from progress", () => {
  const move = { kind: "verb", tick: 5, agent: "j", verb: "go", ok: false, params: { to: "street" }, result: "Blocked." };
  const trace = read([{ ...move, tick: 0 }, ...speech.slice(0, 3), move, { ...move, agent: "third" },
    ...speech.slice(3, 7), { ...move, tick: 15 }, ...speech.slice(7)]);
  const rows = auditBehavior(trace).conversation.futureSequences.rows;
  expect(rows).toMatchObject([{ earlier: 0, t: 15, agents: ["m", "j"], shown: ["00:00:02", "00:00:07"],
    attempts: [{ agent: "j", t: 5, verb: "go", ok: false }] }]);
  const timeline = observerTimeline(trace);
  expect(timeline.summary.continuity.futureSequences.triples).toBe(1);
  expect(timeline.pairs.some(p => p.label.includes("future wording in 3 consecutive turns") && p.label.includes("1 refused"))).toBe(true);
  expect(JSON.stringify([rows, timeline])).not.toContain("PRIVATE");
  const missing = read(speech.filter((_, i) => i !== 2));
  expect(auditBehavior(missing).conversation.futureSequences.rows[0]?.shown).toEqual([null, "00:00:07"]);
  const split = read(speech.map(s => s.agent === "j" && s.kind === "say" ? { ...s, place: "nearby" } : s));
  expect(auditBehavior(split).conversation.futureSequences.summary.triples).toBe(0);
});
