import { expect, it } from "vitest";
import { middleSensitivity, simulationTiming } from "./middle-sensitivity.ts";
import { buildBehaviorTrace } from "./behavior-trace.ts";

const event = (speaker: string, start: number, end: number, words = 2, room = "flat") =>
  ({ id: "duplicate", speaker, start, end, words, room });

it("keeps gains and losses separate even when the number eligible stays unchanged", () => {
  const counts = middleSensitivity([
    event("a", 0, 1), event("b", 2, 2.4), event("a", 2.6, 4),
    event("a", 10, 12.5), event("b", 12, 12.5, 4), event("a", 14, 16),
  ], "recorded");
  expect(counts.floorOnly.brief).toMatchObject({ n: 1, original: 1, eligible: 0, lost: 1, unresolved: 1 });
  for (const r of counts.estimates) {
    expect(r.brief).toMatchObject({ n: 1, eligible: 0, lost: 1, gained: 0, unresolved: 0 });
    expect(r.longer).toMatchObject({ n: 1, eligible: 1, lost: 0, gained: 1 });
  }
});

it("keeps the prior voice in the room when selecting a pair, with earlier speech remodeled too", () => {
  const prior = event("c", 0, 1, 12);
  const pair = [event("a", 1.4, 2), event("b", 3, 4), event("a", 5, 6)];
  const count = (room: string) => middleSensitivity([{ ...prior, room }, ...pair], "recorded", ["b", "a"]);
  expect(count("flat").estimates.map(r => r.brief.lost)).toEqual([1, 1, 0]);
  expect(count("hall").estimates.map(r => r.brief.lost)).toEqual([0, 0, 0]);
  const other = middleSensitivity([prior, pair[0] ?? prior, event("c", 2, 2.4), ...pair.slice(1)], "recorded", ["a", "b"]);
  expect(other.floorOnly.brief.n).toBe(0);
});

it("holds the start-defined group fixed and counts new triples at a rounded 30-second boundary separately", () => {
  const counts = middleSensitivity([event("a", 0.1, 1), event("b", 30.8, 31.2), event("a", 34, 35)], "recorded");
  for (const row of [counts.floorOnly, ...counts.estimates])
    expect(row.brief).toMatchObject({ n: 0, gained: 0, extra: 1 });
});

it("distinguishes unrecorded estimates from overlap and counts no unlocated voice as a matched line", () => {
  const trace = buildBehaviorTrace({ durationSec: 10, simSecondsPerTick: 1,
    worldEvents: ["a", "b", "a", "d"].map((agent, i) => ({
      kind: "say", tick: 2 * i, agent, text: "Yes", place: "dining", ...(i < 3 && { room: "flat" }) })) });
  const result = simulationTiming(trace.speech, ["a", "b"]);
  expect(result).toMatchObject({ starts: 4, observedEnds: 0, missingLocation: 1, estimatedEnds: 0 });
  expect(result.pair?.timing.estimates[0]?.brief).toMatchObject({
    n: 1, unknownBefore: 1, newlyKnown: 1, gained: 0, eligible: 1 });
});
