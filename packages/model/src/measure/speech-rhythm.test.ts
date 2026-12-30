import { expect, it } from "vitest";
import { speechRhythm } from "./speech-rhythm.ts";

const lines = (times: number[]) => times.map((start, i) => ({ speaker: i % 2 ? "q" : "p", start,
  room: "kitchen", words: i + 1, estimatedSpeechSec: i === 0 ? 4 : 1 }));

it("keeps a possible interruption visible without turning scheduled seconds into actual speech ends", () => {
  const rows = lines([0, 1, 3, 5, 6]);
  expect(speechRhythm(rows, 1)).toMatchObject({ available: true, windows: 1, regular: [], dense: [
    { speakers: 2, earlier: 0, t: 6, words: 15, estimatedOverlap: true, measuredOverlap: null },
  ] });
  expect(speechRhythm(rows.map(r => ({ ...r, end: r.start + 0.75 })), 1).dense[0]?.measuredOverlap).toBe(false);
  expect(speechRhythm(rows.map(r => ({ ...r, end: r.start + 1.01 })), 1).dense[0]?.measuredOverlap).toBe(true);
  expect(speechRhythm(lines([0, 0, 1, 2, 3, 6]), 1).dense).toHaveLength(2);
});

it("separates rooms, breaks, single voices and coarser grids", () => {
  const rows = lines([0, 3, 6, 9, 12, 15]);
  expect(speechRhythm(rows, 1).regular).toHaveLength(2);
  expect(speechRhythm(rows.map(r => ({ ...r, room: r.speaker })), 1).windows).toBe(0);
  expect(speechRhythm(rows.map(r => ({ ...r, speaker: "p" })), 1).windows).toBe(0);
  expect(speechRhythm(lines([0, 1, 32, 33, 34]), 1).windows).toBe(0);
  for (const step of [5, null]) expect(speechRhythm(rows, step)).toMatchObject({ available: false, windows: 0 });
});
