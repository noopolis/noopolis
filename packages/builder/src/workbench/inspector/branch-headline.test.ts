import assert from "node:assert/strict";
import { test } from "vitest";
import type { BranchComparison, SalesComparison } from "../../simulation/live/index.ts";
import type { FirstChange } from "./branch-first-change.ts";
import { branchHeadline, coverageText, cutText, lateStart } from "./branch-headline.ts";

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

// The first change as the result's own row lists it (branch-first-change.ts), so the headline and the row agree.
const found = (minute: number, kind: FirstChange["kinds"][number], said: string): FirstChange => ({ tick: 60 + Math.round((minute - 425) * 12), minute, kinds: [kind], said: [said], lines: [said] });
const credit = found(440, "setting", "B alone set every credit card limit to 200 (4 accounts)");

test("a setting only B applied is named, with the unchanged movement and sales said apart from it", () => {
  // The 9f711837c hold: B set four limits to 200 at 07:20, nobody moved or paid differently.
  const text = branchHeadline(same(61), "Brewed Awakening", money([1, 3], [1, 3]), credit);
  assert.equal(text, "The same movement and sales in both arms, but from 07:20 B alone set every credit card limit to 200 (4 accounts) in this run.");
  assert.doesNotMatch(text, /ran the same|made no difference/);
});

test("arms that walk alike under a different sky never read as the same", () => {
  assert.equal(branchHeadline(same(61), "Cafe", undefined, found(430, "sky", "the sky differs, rain 0% in A and 80% in B")),
    "The same movement in both arms, but from 07:10 the sky differs, rain 0% in A and 80% in B in this run.");
});

test("differing sales still lead even when a setting also changed", () => {
  assert.match(branchHeadline(same(61), "Cafe", money([1, 3], [2, 6]), credit), /^The same movement in both arms, but B settled 2 sales for 6 against A's 1 sale for 3 at Cafe in this run\.$/);
});

test("a bulletin that parts the city is dated by the first change the result lists", () => {
  const parted: BranchComparison = { ...same(61), identical: false, first: { tick: 72, minute: 441, moved: [], onlyA: [], onlyB: ["transmission.origin City newsroom"] } };
  assert.equal(branchHeadline(parted, "Cafe", undefined, found(440, "setting", "x")), "The same 2 entries at Cafe, but the arms first differ in the city at 07:20 in this run.");
});

test("equality is said only with no recorded change, an incomplete run draws nothing and a late change says so", () => {
  assert.equal(branchHeadline(same(61), "Cafe", money([1, 3], [1, 3])), "Both arms ran the same. The change made no difference here.");
  assert.match(branchHeadline(same(30, 61), "Cafe", money([1, 3], [1, 3]), credit), /^Incomplete:/);
  const late = lateStart({ at: 60, window: 120, change: { kind: "credit", limit: 200, after: 15 } }, 425, 1 / 12);
  assert.equal(late, 440, "15 min is 180 ticks, past a 120 tick window");
  assert.equal(lateStart({ at: 60, window: 360, change: { kind: "credit", limit: 200, after: 15 } }, 425, 1 / 12), undefined);
  assert.equal(branchHeadline(same(61), "Cafe", money([1, 3], [1, 3]), undefined, late), "The change starts at 07:20, after the window ends, so nothing in the window could differ. Compare for longer to see it.");
});

test("a wage only B paid is named even when sales match", () => {
  const wage: FirstChange = { tick: 0, minute: 420, kinds: ["wage", "balance"], said: ["B alone paid Gus 5 in wages", "Brewed Awakening's till holds 100 in A and 95 in B"], lines: [] };
  assert.equal(branchHeadline(same(61), "Brewed Awakening", money([0, 0], [0, 0]), wage),
    "The same movement and sales in both arms, but from 07:00 B alone paid Gus 5 in wages and Brewed Awakening's till holds 100 in A and 95 in B in this run.");
});

test("a cut window names the session's last tick and its clock, never the day's end", () => {
  assert.equal(cutText({ at: 60, window: 60 }, 425, 1 / 12), "The window asked for ran past the end of this run's session, so both arms compare only to tick 119 (07:09), the session's last tick.");
});

test("with the change in arm A, the sentence reads arm A against B as it is", () => {
  const staff = (n: number) => [{ minute: 480, staff: Array.from({ length: n }, (_, i) => "s" + i) }];
  const extra: BranchComparison = { ...same(61), identical: false, a: { ...arm, entries: 8, staffing: staff(3) }, b: { ...arm, entries: 7, staffing: staff(2) } };
  assert.equal(branchHeadline(extra, "Brewed Awakening", undefined, undefined, undefined, "A"), "3 on shift instead of 2, 1 more entry at Brewed Awakening in this run.");
  assert.equal(branchHeadline(extra, "Brewed Awakening"), "2 on shift instead of 3, 1 fewer entry at Brewed Awakening in this run.", "B changed reads B against A");
  assert.match(branchHeadline(same(61), "Cafe", money([2, 6], [1, 3]), credit, undefined, "A"), /^The same movement in both arms, but A settled 2 sales for 6 against B's 1 sale for 3 at Cafe in this run\.$/);
});
