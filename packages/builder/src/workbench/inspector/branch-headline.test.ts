import assert from "node:assert/strict";
import { test } from "vitest";
import type { BranchComparison, SalesComparison } from "../../simulation/live/index.ts";
import { branchHeadline, coverageText } from "./branch-headline.ts";

const arm = { fromMinute: 425, toMinute: 485, entries: 2, visitors: ["gus"], staffing: [] } as Partial<BranchComparison["a"]> as BranchComparison["a"];
const same = (shared: number, requested = shared): BranchComparison => ({ at: 60, window: requested, sameHistory: true, identical: true, changed: [], a: arm, b: arm,
  coverage: { requested: 60 + requested, a: 60 + shared, b: 60 + shared, shared, complete: shared >= requested } });
const tally = (count: number, sum: number) => ({ count, sum, buyers: count });
const money = (a: [number, number], b: [number, number]) => ({ sameOpening: true, sameBefore: true, faults: [], place: { a: tally(...a), b: tally(...b) },
  city: { a: tally(...a), b: tally(...b) } }) as Partial<SalesComparison> as SalesComparison;

test("arms that move alike yet settle different sales are never called the same", () => {
  // The credit probe: both arms walk the same, A settles 1 sale for 3 and B 2 sales for 6.
  const text = branchHeadline(same(61), "Brewed Awakening", money([1, 3], [2, 6]));
  assert.doesNotMatch(text, /made no difference|ran the same/);
  assert.match(text, /same movement/i);
  assert.match(text, /B settled 2 sales for 6 against A's 1 sale for 3 at Brewed Awakening/);
  assert.match(branchHeadline(same(61), "Cafe", money([1, 3], [1, 3])), /made no difference/, "the same movement and money is the same run");
});

test("the coverage line names the last tick both arms reached, never the one after", () => {
  const text = coverageText({ at: 60, window: 2 }, same(1, 2));
  assert.match(text, /reached tick 60/);
  assert.match(text, /only tick 60 to 60/);
  assert.match(text, /^Window tick 60 to 61\./, "the window asked for ends at tick 61, inclusive");
  assert.doesNotMatch(text, /62/);
  assert.match(coverageText({ at: 60, window: 60 }, same(60)), /Window tick 60 to 119\. Arm A reached tick 119, arm B tick 119: both reached the end\./);
});

test("arms that count the same at the place but differ in the city say when they first differ", () => {
  const parted: BranchComparison = { ...same(61), identical: false, first: { tick: 72, minute: 441, moved: [], onlyA: [], onlyB: ["transmission.origin City newsroom"] } };
  assert.equal(branchHeadline(parted, "Brewed Awakening"), "The same 2 entries at Brewed Awakening, but the arms first differ in the city at 07:21 in this run.");
});

test("arms that walk alike under a different sky never read as the same", () => {
  assert.equal(branchHeadline(same(61), "Cafe", undefined, 430), "The same movement in both arms, but the sky differed from 07:10 in this run.");
});
