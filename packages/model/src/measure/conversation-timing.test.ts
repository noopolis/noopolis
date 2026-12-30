import { expect, it } from "vitest";
import { startTimeControl } from "./conversation-timing.ts";

it("counts known overlaps separately from ties introduced by a clock grid", () => {
  const rows = [
    { room: "one", speaker: "a", start: 0, end: 3000, words: 8 },
    { room: "one", speaker: "b", start: 1000, end: 1900, words: 1 },
    { room: "two", speaker: "a", start: 1500, end: 1650, words: 1 },
    { room: "two", speaker: "b", start: 1820, end: 1970 },
    { room: "three", speaker: "c", start: 1970, end: 2300, words: 2 },
    { room: "three", speaker: "d", start: 2010, end: 2450 },
    { room: "three", speaker: "c", start: 2300, words: 1 },
    { room: "three", speaker: "d", start: 2500, words: 12 },
    { room: "one", speaker: "a", start: 31001, words: 2 },
  ];
  expect(startTimeControl(rows, 1000)).toEqual({
    observed: 3, overlapping: 2, fastBeforeRounding: 2, flagged: 2, flaggedWithOverlap: 1,
    flaggedWithoutOverlap: 1, introducedByRounding: 1, hiddenByRounding: 1, tied: 1,
  });
  expect(startTimeControl(rows, 5000)).toMatchObject({ observed: 3, flagged: 3, tied: 3, overlapping: 2 });
  expect(() => startTimeControl(rows, 0)).toThrow("positive grid");
});
