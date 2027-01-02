import { expect, it } from "vitest";
import { lengthDistance, turnProfile } from "./turn-profile.ts";

const phrase = (start: number, speaker: string, words: number, room = "home") => ({ start, speaker, words, room });
it("keeps tied speakers and long silences, and joins only an uninterrupted contribution in the same room", () => {
  const sample = [phrase(0, "A", 1), phrase(1, "B", 1), phrase(2, "C", 10, "away"), phrase(3, "B", 3),
    phrase(3, "A", 2), phrase(4, "B", 2), phrase(11, "B", 1), phrase(49, "A", 21)];
  expect(turnProfile(sample).all.counts).toEqual([6, 0, 1, 1]);
  const joined = turnProfile(sample, 6);
  expect(joined.all.counts).toEqual([4, 1, 1, 1]);
  expect(joined.afterSwitchWithin30Sec.counts).toEqual([2, 1, 0, 0]);
  expect(turnProfile(sample, 0)).toMatchObject({ segments: 8, all: { samples: 8 } });
  expect(turnProfile([]).all.shortFraction).toBeNull();
  expect(() => turnProfile([phrase(1, "A", 0)])).toThrow();
  expect(() => turnProfile([phrase(2, "A", 2), phrase(1, "A", 2)])).toThrow();
});

it("compares the whole length distribution, including lost long contributions and no observations", () => {
  expect(lengthDistance([2, 2, 2, 2], [1, 1, 1, 1])).toBe(0);
  expect(lengthDistance([2, 2, 2, 2], [8, 0, 0, 0])).toBe(0.75);
  expect(lengthDistance([0, 0, 0, 0], [1, 1, 1, 1])).toBeNull();
  expect(() => lengthDistance([1], [1])).toThrow();
});
