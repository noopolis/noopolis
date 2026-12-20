import assert from "node:assert/strict";
import { test } from "vitest";
import type { Payment } from "@noopolis/model";
import type { ArmSales, ArmSummary, BranchComparison, BranchTrial } from "../../simulation/live/index.ts";
import { primaryOutcome, spansFor, spanTicks } from "./branch-primary.ts";

// One minute a tick from 07:00 (tick 60), 120 ticks both arms reached.
const arm = (series: number[], arrivals: number[]): ArmSummary => ({ fromMinute: 420, series, arrivals: arrivals.map((minute) => ({ person: "p" + minute, minute })) }) as Partial<ArmSummary> as ArmSummary;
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
  assert.equal(primaryOutcome(trial(), "spending", "all", 60, "cafe"), undefined, "no Banking, no spending measured");
});
