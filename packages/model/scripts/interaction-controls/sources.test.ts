import { expect, it } from "vitest";
import { secondGrid } from "./sources.ts";
import { joinedContributions } from "../../src/measure/phrase-reuse.ts";
import { turnProfile } from "../../src/measure/turn-profile.ts";

it("keeps an intervening speaker even when all three starts land in the same second", () => {
  const words = [
    { start: 1900, speaker: "a", text: "Three" },
    { start: 1000, speaker: "a", text: "One" },
    { start: 1500, speaker: "b", text: "Two" },
  ].map(r => ({ ...r, room: "hall" }));
  const grid = secondGrid(words);
  expect(grid.map(r => [r.text, r.start])).toEqual([["One", 1], ["Two", 1], ["Three", 1]]);
  expect(joinedContributions(grid)).toHaveLength(3);
  expect(joinedContributions(secondGrid(words, true))).toHaveLength(2);
  expect(words[0]?.start).toBe(1900);
  const counts = words.toSorted((a, b) => a.start - b.start).map(r => ({ ...r, words: 1, start: Math.floor(r.start / 1000) }));
  expect(turnProfile(counts, 6).all.samples).toBe(joinedContributions(grid).length);
});

it("preserves the provided order on exact ties and across a second boundary", () => {
  const rows = [2000, 1999, 2000].map((start, n) => ({ start, speaker: "p" + n, room: "a", text: "I see." }));
  expect(secondGrid(rows).map(r => [r.start, r.speaker])).toEqual([[1, "p1"], [2, "p0"], [2, "p2"]]);
});
