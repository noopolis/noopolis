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

it("finds four back-to-back starts when the intervals differ and the earlier density test is silent", () => {
  const rows = lines([0, 5, 6, 8, 9]).map((r, i) => ({ ...r, id: String(i), estimatedSpeechSec: [5, 1, 2, 1, 1][i] ?? 1 }));
  const links = new Map(rows.map((r, i) => [r.id, i === 3 ? [] : [String(i - 1)]]));
  const result = speechRhythm(rows, 1, links);
  expect(result).toMatchObject({ dense: [], regular: [], measured: { known: 0, aligned: [] },
    estimated: { alternating: 1, known: 1, oneSecondOrMore: 1, nonOverlapping: 1,
      aligned: [{ earlier: 0, t: 9, linked: 3, speakers: ["p", "q"] }] } });
  links.delete("1");
  expect(speechRhythm(rows, 1, links).estimated.aligned[0]?.linked).toBeNull();
  expect(speechRhythm(rows.map((r, i) => i === 3 ? { ...r, speaker: "z" } : r), 1).estimated.alternating).toBe(0);
  expect(speechRhythm(rows.map((r, i) => i === 1 ? { ...r, speaker: "p" } : r), 1).estimated.alternating).toBe(0);
});

it("keeps measured boundaries, overlaps, zero-length rounded clips, missing values and cutoffs separate", () => {
  const base = lines([0, 1, 2, 3, 4, 5]);
  const test = (duration: number) => speechRhythm(base.map(r => ({ ...r, end: r.start + duration })), 1).measured;
  expect(test(1).aligned).toHaveLength(2);
  expect(test(0)).toMatchObject({ known: 2, oneSecondOrMore: 0 });
  expect(test(-1).known).toBe(0);
  expect(test(NaN).known).toBe(0);
  expect(test(2)).toMatchObject({ known: 2, oneSecondOrMore: 2, nonOverlapping: 0 });
  expect(speechRhythm(base.slice(0, 4), 1).estimated.aligned).toEqual([]);
  expect(speechRhythm(base.map(r => ({ ...r, end: r.start + 1 })), 5).measured.known).toBe(0);
});
