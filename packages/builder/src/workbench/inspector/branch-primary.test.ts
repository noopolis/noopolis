import assert from "node:assert/strict";
import { test } from "vitest";
import type { Payment } from "@noopolis/model";
import type { ArmPassingRecord, ArmSales, ArmSummary, BranchComparison, BranchTrial } from "../../simulation/live/index.ts";
import { primaryOf, primaryOutcome, spansFor, spanTicks } from "./branch-primary.ts";

// One minute a tick from 07:00 (tick 60), 120 ticks both arms reached.
const arm = (series: number[], arrivals: number[]): ArmSummary => ({ fromMinute: 420, series, arrivals: arrivals.map((minute) => ({ person: "p" + minute, tick: minute - 360, minute })) }) as Partial<ArmSummary> as ArmSummary;
const pay = (tick: number, amount: number): Payment => ({ id: "pay-" + tick, session: 0, tick, minute: 360 + tick, time: "", place: "cafe", buyer: "gus", seller: "place:cafe", amount, method: "debit", sellerBalance: 0, buyerBalance: 0 });
const sales = (payments: Payment[]): ArmSales => ({ banking: true, payments } as Partial<ArmSales> as ArmSales);
const cumulative = (at: number[]): number[] => Array.from({ length: 120 }, (_, i) => at.filter((t) => t <= i).length);
const trial = (money?: [Payment[], Payment[]]): BranchTrial => ({ seed: "s", transmissions: { a: [], b: [] }, readings: { a: [{ tick: 60, time: "", agents: [], tickMinutes: 1, needs: { localMinute: 420, agents: [] } }], b: [] },
  comparison: { a: arm(cumulative([5, 70, 100]), [425, 490]), b: arm(cumulative([5, 20, 70, 100, 110]), [425, 440, 490, 530]), coverage: { requested: 180, a: 180, b: 180, shared: 120, complete: true } } as Partial<BranchComparison> as BranchComparison,
  ...(money && { sales: { a: sales(money[0]), b: sales(money[1]), comparison: {} as NonNullable<BranchTrial["sales"]>["comparison"] } }) });

test("a span is the window's whole, its first half hour or hour, or its last hour, inside the ticks both reached", () => {
  assert.deepEqual(spansFor(30), ["all"]);
  assert.deepEqual(spansFor(60), ["all", "first30"]);
  assert.deepEqual(spansFor(120), ["all", "first30", "first60", "last60"]);
  assert.deepEqual(spanTicks("first60", 60, 120, 1), [60, 120]);
  assert.deepEqual(spanTicks("last60", 60, 120, 1), [120, 180]);
  assert.deepEqual(spanTicks("first60", 60, 40, 1), [60, 100], "clipped to the ticks both reached");
});

test("entries, stops and spending count each arm's own record over the span", () => {
  const t = trial([[pay(65, 3), pay(150, 4)], [pay(65, 3), pay(130, 3), pay(150, 4)]]);
  assert.deepEqual(primaryOutcome(t, "entries", "all", 60, "cafe"), { a: 3, b: 5, from: 420, to: 540, unit: "entries" });
  assert.deepEqual(primaryOutcome(t, "entries", "last60", 60, "cafe"), { a: 2, b: 3, from: 480, to: 540, unit: "entries" });
  assert.deepEqual(primaryOutcome(t, "visits", "first60", 60, "cafe"), { a: 1, b: 2, from: 420, to: 480, unit: "stops" });
  assert.deepEqual(primaryOutcome(t, "spending", "last60", 60, "cafe"), { a: 4, b: 7, from: 480, to: 540, unit: "spent" });
  assert.equal(primaryOutcome(trial(), "spending", "all", 60, "cafe"), "no money moves in this run", "no Banking, no spending measured");
});

test("a span across midnight counts the stop at 00:01 by its tick, as by day", () => {
  // Tick 1 is 23:59, the customer enters at tick 3 (00:01), the window ends at tick 5 (00:03).
  const at = (start: number): BranchTrial => {
    const one = { fromMinute: start, series: [0, 0, 1, 1], arrivals: [{ person: "customer", tick: 3, minute: (start + 2) % 1440 }] } as Partial<ArmSummary> as ArmSummary;
    return { readings: { a: [{ tick: 1, time: "", agents: [], tickMinutes: 1, needs: { localMinute: start, agents: [] } }], b: [] },
      comparison: { a: one, b: one, coverage: { requested: 5, a: 5, b: 5, shared: 4, complete: true } } as Partial<BranchComparison> as BranchComparison } as Partial<BranchTrial> as BranchTrial;
  };
  const a = (t: BranchTrial, p: "visits" | "entries"): number | undefined => { const o = primaryOutcome(t, p, "all", 1, "cafe"); return typeof o === "string" ? undefined : o.a; };
  assert.deepEqual([a(at(600), "visits"), a(at(600), "entries")], [1, 1], "by day");
  assert.deepEqual([a(at(1439), "visits"), a(at(1439), "entries")], [1, 1], "23:59 to 00:03");
});

test("passers-by count walkers near the door who never go in, over the span, and say why when an arm cannot", () => {
  const door = { tick: 0, points: [[0, 0, 0]], source: "layout" as const };
  const near = (...at: [number, string][]): ArmPassingRecord => ({ door, nearDoor: at.map(([tick, person]) => ({ tick, person })) });
  const both = (a: ArmPassingRecord, b: ArmPassingRecord): BranchTrial => ({ ...trial(), passing: { a, b } });
  const t = both(near([64, "p425"], [70, "ida"], [71, "ida"], [150, "max"]), near([70, "ida"]));
  assert.deepEqual(primaryOutcome(t, "passers", "all", 60, "cafe"), { a: 2, b: 1, from: 420, to: 540, unit: "passers-by" }, "the entrant p425 is an entry; ida counts once");
  assert.deepEqual(primaryOutcome(t, "passers", "first30", 60, "cafe"), { a: 1, b: 1, from: 420, to: 450, unit: "passers-by" });
  assert.equal(primaryOutcome(both(near(), { nearDoor: [] }), "passers", "all", 60, "cafe"), "in arm B the layout gives this place no door and nobody has entered it yet, so where its door stands is not known");
  assert.equal(primaryOutcome(trial(), "passers", "all", 60, "cafe"), "this run kept no walking record");
  assert.equal(primaryOf(["entries", "passers"], "passers", true), "passers", "a saved Passers-by choice counts while picked");
  assert.equal(primaryOf(["entries"], "passers", true), "entries", "and falls back when turned off");
});

test("the outcome counted first follows the instruments picked, saved choices included", () => {
  assert.equal(primaryOf(["entries", "visits"], "entries", true), "entries");
  assert.equal(primaryOf(["visits", "mood"], "entries", true), "visits", "Entries off: a saved Entries choice no longer counts");
  assert.equal(primaryOf(["spending"], "spending", false), undefined, "no Banking, no spending");
  assert.equal(primaryOf(["mood"], "entries", true), undefined, "Mood alone counts nothing first");
});
