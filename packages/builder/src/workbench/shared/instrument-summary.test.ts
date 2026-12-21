import { benchmarkTimer } from "../../../scripts/benchmark-driver.ts";
import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { PlaceReadingStore, type ReadingAgent } from "./instrument-readings.ts";
import { type Scope } from "./instrument-scopes.ts";
import { armsMatched, summarizeArms } from "./instrument-summary.ts";
import type { ReadingVitals } from "./instrument-vitals.ts";

const HOME: Scope = { value: "home", label: "Home", ids: ["home"], kind: "place" };
const vit: Record<string, ReadingVitals> = { a: { mood: 60, energy: 50, hunger: 30 }, b: { mood: 40, energy: 30, hunger: 50 } };
const agents: ReadingAgent[] = ["a", "b"].map((id) => ({ id, place: "home", moving: false }));
const time = (tick: number): string => { const m = (18 * 60 + tick * 10) % 1440; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
const arm = (id: string, ticks: number[], withVitals = true) => {
  const store = new PlaceReadingStore();
  for (const t of ticks) store.ingest({ tick: t, time: time(t), agents, ...(withVitals && { vitals: vit }), tickMinutes: 10 });
  return { id, store };
};

describe("per-arm summaries", () => {
  test("arms read to the same tick are matched, one that stopped early is not, and a gap is named never zeroed", () => {
    const same = summarizeArms([arm("a", [10, 11, 12, 13]), arm("b", [10, 11, 12, 13])], HOME);
    assert.equal(armsMatched(same), true);
    const short = summarizeArms([arm("a", [10, 11, 12, 13]), arm("b", [10, 11, 12])], HOME);
    assert.equal(armsMatched(short), false);
    const bare = summarizeArms([arm("a", [10, 11, 12, 13]), arm("b", [10, 11, 12, 13], false), { id: "c", store: undefined }], HOME);
    const [first, second, third] = bare;
    assert.equal(first?.coverage, "full");
    assert.ok(second?.coverage === "partial" && second.missing.includes("mood") && second.missing.includes("stress"));
    assert.equal(third?.coverage, "none");
    assert.equal(armsMatched(bare), true, "an arm with no readings does not decide the window, it is flagged on its own");
    assert.equal(armsMatched(summarizeArms([arm("a", [10, 11, 12, 13]), { id: "c", store: undefined }], HOME)), false, "one arm alone has nothing to match");
    assert.equal(armsMatched(summarizeArms([{ id: "c", store: undefined }, { id: "d", store: undefined }], HOME)), false, "no arm read anything");
    const long = summarizeArms([arm("a", [10, 11, 12]), arm("b", [12])], HOME);
    assert.equal(armsMatched(long), false, "the same end, but one arm saw three ticks and the other one");
    const gap = summarizeArms([arm("a", [10, 11, 12]), arm("b", [10, 12])], HOME);
    assert.equal(armsMatched(gap), false, "the same ends, a tick unobserved in one");
    const sameSize = summarizeArms([arm("a", [10, 11, 13]), arm("b", [10, 12, 13])], HOME);
    assert.equal(armsMatched(sameSize), false, "same first, last and count, but a different tick missing inside");
    assert.equal(armsMatched(summarizeArms([arm("a", [10, 12, 13]), arm("b", [10, 12, 13])], HOME)), true, "the same ticks read");
    const seven = summarizeArms([arm("a", [0, 2, 44, 71, 87, 100, 240]), arm("b", [0, 69, 88, 104, 140, 157, 240])], HOME);
    assert.equal(armsMatched(seven), false, "seven ticks each with the same ends and count, read at different ticks");
    assert.deepEqual(seven[0]?.coverage !== "none" && seven[0]?.measures.observed, [[0, 0], [2, 2], [44, 44], [71, 71], [87, 87], [100, 100], [240, 240]], "the ticks themselves, not a summary of them");
  });

  test("long runs compare correctly with consecutive ticks and alternating gaps", () => {
    const ticks = (n: number, step: number): number[] => Array.from({ length: n }, (_, i) => i * step);
    const gapless = arm("a", ticks(20_000, 1)), same = arm("b", ticks(20_000, 1));
    const spaced = arm("c", ticks(10_000, 2)), spacedToo = arm("d", ticks(10_000, 2));
    const timer = benchmarkTimer();
    const whole = summarizeArms([gapless, same], HOME), gaps = summarizeArms([spaced, spacedToo], HOME);
    const took = timer?.();
    assert.ok(whole[0]?.coverage !== "none" && whole[0]?.measures.observed.length === 1, "20,000 consecutive ticks are one run");
    assert.ok(gaps[0]?.coverage !== "none" && gaps[0]?.measures.observed.length === 10_000, "every second tick is its own run");
    assert.deepEqual([armsMatched(whole), armsMatched(gaps)], [true, true]);
    if (took !== undefined) assert.ok(took < 3000, `summaries and comparison took ${Math.round(took)} ms`);
  });
});
