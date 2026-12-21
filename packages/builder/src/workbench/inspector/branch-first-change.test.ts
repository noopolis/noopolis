import assert from "node:assert/strict";
import { test } from "vitest";
import type { Payment } from "@noopolis/model";
import type { ArmSales, ArmSummary, BranchComparison, BranchTrial } from "../../simulation/live/index.ts";
import { firstChange, firstChangeTime } from "./branch-first-change.ts";

const pay = (buyer: string, tick: number, method: Payment["method"]): Payment => ({ id: "pay-" + tick, session: 0, tick, minute: 425 + (tick - 60) / 12, time: "", place: "cafe",
  buyer, seller: "place:cafe", amount: 3, method, sellerBalance: 0, buyerBalance: 0 });
const sales = (payments: Payment[], limits?: ArmSales["limits"]): ArmSales => ({ banking: true, forked: { run: "r", session: 0, tick: 60 }, opening: {}, before: [], wagesBefore: [],
  payments, wages: [], sessions: 0, problems: [], tills: [], tillTrail: [], visits: [], from: 60, to: 600, ...(limits && { limits }) });
const arm = { fromMinute: 425 } as Partial<ArmSummary> as ArmSummary;
const trial = (a: ArmSales, b: ArmSales, first?: BranchComparison["first"]): BranchTrial => ({ seed: "s", transmissions: { a: [], b: [] },
  readings: { a: [{ tick: 60, time: "07:05", agents: [], tickMinutes: 1 / 12, needs: { localMinute: 425, agents: [] } }], b: [] },
  comparison: { a: arm, b: arm, coverage: { requested: 600, a: 600, b: 600, shared: 540, complete: true }, ...(first && { first }) } as Partial<BranchComparison> as BranchComparison, sales: { a, b, comparison: {} as NonNullable<BranchTrial["sales"]>["comparison"] } });
const name = (id: string): string => id, place = (): string => "Cafe";

test("arms that walk alike but set a credit limit apart first differ when B sets it, not never", () => {
  // Credit from 15 minutes after the moment: tick 60 + 180. Nobody moved or paid differently.
  const change = firstChange(trial(sales([]), sales([], [{ tick: 240, limit: 200, accounts: 4 }])), 60, name, place);
  assert.equal(firstChangeTime(change), "07:20");
  assert.deepEqual(change?.lines, ["Only in B: every credit card limit set to 200 (4 accounts)"]);
});

test("a payment one arm settles alone is a change; shared limits and shared sales are not", () => {
  const both = [{ tick: 61, limit: 300, accounts: 4 }], gus = pay("gus", 100, "debit");
  assert.equal(firstChange(trial(sales([gus], both), sales([gus], both)), 60, name, place), undefined, "nothing differs");
  const change = firstChange(trial(sales([gus], both), sales([gus, pay("dev", 300, "credit")], both)), 60, name, place);
  assert.equal(change?.tick, 300);
  assert.deepEqual(change?.lines, ["Only in B: dev paid 3 by credit at Cafe"]);
  const moved = firstChange(trial(sales([]), sales([pay("dev", 300, "credit")]), { tick: 200, minute: 436, moved: [], onlyA: [], onlyB: ["presence.arrived dev"] }), 60, name, place);
  assert.equal(moved?.tick, 200, "the earliest of the three");
});

test("rain in one arm is a change at the first reading whose sky differs", () => {
  const sky = (rain: number) => ({ cloud: rain ? 0.95 : 0.2, rain, wet: 0, sun: 1, wind: 0, direction: 0 });
  const read = (tick: number, rain: number) => ({ tick, time: "", agents: [], tickMinutes: 1 / 12, needs: { localMinute: 425 + (tick - 60) / 12, weather: sky(rain), agents: [] } });
  const rainy: BranchTrial = { ...trial(sales([]), sales([])), readings: { a: [read(60, 0), read(61, 0), read(72, 0)], b: [read(60, 0), read(61, 0.8), read(72, 0.8)] } };
  const change = firstChange(rainy, 60, name, place);
  assert.equal(change?.tick, 61);
  assert.deepEqual(change?.lines, ["The sky: rain 0% in A, 80% in B"]);
});

test("a difference past the ticks both arms reached is not a change in the window", () => {
  // Both arms reached tick 599 (60 + 540): a limit B set at tick 600 falls outside.
  assert.equal(firstChange(trial(sales([]), sales([], [{ tick: 600, limit: 200, accounts: 4 }])), 60, name, place), undefined);
  assert.deepEqual(firstChange(trial(sales([]), sales([], [{ tick: 599, limit: 200, accounts: 4 }])), 60, name, place)?.kinds, ["setting"]);
});

test("a wage only B paid is the first change, at its tick, with the till it came from", () => {
  // The e59ce7d4f hold: payroll paid Gus 5 in B only, from the café till (100 to 95), and sales matched.
  const b: ArmSales = { ...sales([]), wages: [{ tick: 72, staff: "gus", place: "cafe", sum: 5 }], tills: [{ till: "place:cafe", start: 100, end: 95, taken: 0, paid: 5 }], tillTrail: [[72, "place:cafe", 95]] };
  const a: ArmSales = { ...sales([]), tills: [{ till: "place:cafe", start: 100, end: 100, taken: 0, paid: 0 }] };
  const change = firstChange(trial(a, b), 60, name, place);
  assert.equal(firstChangeTime(change), "07:06");
  assert.deepEqual(change?.kinds, ["wage", "balance"]);
  assert.deepEqual(change?.lines, ["Only in B: gus earned 5 at Cafe", "Cafe's till: 100 in A, 95 in B"]);
  assert.equal(firstChange(trial(b, b), 60, name, place), undefined, "the same wage in both arms is no change");
});

test("a limit only arm A set, when the change was applied to A, is named as A's", () => {
  const change = firstChange(trial(sales([], [{ tick: 240, limit: 200, accounts: 4 }]), sales([])), 60, name, place);
  assert.deepEqual([firstChangeTime(change), change?.said], ["07:20", ["A alone set every credit card limit to 200 (4 accounts)"]]);
});
