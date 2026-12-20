import assert from "node:assert/strict";
import { test } from "vitest";
import type { Payment } from "@noopolis/model";
import type { ArmSales, ArmSummary, ArmVisit, BranchComparison, BranchTrial } from "../../simulation/live/index.ts";
import { visitorRows } from "./branch-visitors.ts";

const pay = (buyer: string, tick: number, amount: number): Payment => ({ id: "pay-" + tick, session: 0, tick, minute: 0, time: "07:00", place: "cafe", buyer, seller: "place:cafe",
  amount, method: "debit", sellerBalance: 0, buyerBalance: 0 });
const sales = (visits: ArmVisit[], payments: Payment[]): ArmSales => ({ banking: true, forked: { run: "r", session: 0, tick: 10 }, opening: {}, before: [], wagesBefore: [],
  payments, wages: [], sessions: 0, problems: [], tills: [], tillTrail: [], visits, from: 10, to: 20 });
const came = (a: string[], b: string[]): BranchComparison => ({ a: { visitors: a } as Partial<ArmSummary> as ArmSummary, b: { visitors: b } as Partial<ArmSummary> as ArmSummary }) as Partial<BranchComparison> as BranchComparison;
const trial = (a: ArmVisit[], b: ArmVisit[], pa: Payment[] = [], pb: Payment[] = []): BranchTrial => ({ seed: "s", readings: { a: [], b: [] }, transmissions: { a: [], b: [] },
  comparison: came([], []),
  sales: { a: sales(a, pa), b: sales(b, pb), comparison: {} as NonNullable<BranchTrial["sales"]>["comparison"] } });

test("each visitor's record per arm, from that arm's visits and payments, the ones that differ first", () => {
  const rows = visitorRows(trial(
    [{ person: "gus", place: "cafe", arrived: 12, arrivedMinute: 431, served: 14, servedMinute: 435 }, { person: "ann", place: "cafe", arrived: 15, arrivedMinute: 440, left: 18 }],
    [{ person: "gus", place: "cafe", arrived: 12, arrivedMinute: 431, served: 14, servedMinute: 435 }, { person: "dev", place: "cafe", arrived: 16, arrivedMinute: 445 },
      { person: "max", place: "elsewhere", arrived: 11, arrivedMinute: 430 }],
    [pay("gus", 14, 3)], [pay("gus", 14, 3)]), "cafe");
  assert.deepEqual(rows, [
    { person: "ann", a: "In 07:20, left unserved", b: "No visit", differs: true },
    { person: "dev", a: "No visit", b: "In 07:25, still inside at the end", differs: true },
    { person: "gus", a: "In 07:11, paid 3 after 4 min", b: "In 07:11, paid 3 after 4 min", differs: false },
  ]);
});

test("without Banking only who came is recorded, never service", () => {
  const plain: BranchTrial = { ...trial([], []), comparison: came(["gus"], []) };
  delete plain.sales;
  assert.deepEqual(visitorRows(plain, "cafe"), [{ person: "gus", a: "Visited", b: "No visit", differs: true }]);
});
