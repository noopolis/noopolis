import assert from "node:assert/strict";
import { test } from "vitest";
import type { Payment } from "@noopolis/model";
import type { ArmSales, ArmSummary, ArmVisit, BranchComparison, BranchTrial } from "../../simulation/live/index.ts";
import { visitorRows } from "./branch-visitors.ts";

const pay = (buyer: string, tick: number, amount: number): Payment => ({ id: "pay-" + tick, session: 0, tick, minute: 0, time: "07:00", place: "cafe", buyer, seller: "place:cafe",
  amount, method: "debit", sellerBalance: 0, buyerBalance: 0 });
const sales = (visits: ArmVisit[], payments: Payment[]): ArmSales => ({ banking: true, forked: { run: "r", session: 0, tick: 10 }, opening: {}, before: [], wagesBefore: [],
  payments, wages: [], sessions: 0, problems: [], tills: [], tillTrail: [], visits, from: 10, to: 20 });
type Came = { person: string; minute: number };
const summary = (arrivals: Came[]): ArmSummary => ({ visitors: [...new Set(arrivals.map((x) => x.person))].sort(), arrivals }) as Partial<ArmSummary> as ArmSummary;
const came = (a: Came[], b: Came[]): BranchComparison => ({ a: summary(a), b: summary(b) }) as Partial<BranchComparison> as BranchComparison;
const trial = (a: ArmVisit[], b: ArmVisit[], pa: Payment[] = [], pb: Payment[] = [], ca: Came[] = [], cb: Came[] = []): BranchTrial => ({ seed: "s", readings: { a: [], b: [] }, transmissions: { a: [], b: [] },
  comparison: came(ca, cb),
  sales: { a: sales(a, pa), b: sales(b, pb), comparison: {} as NonNullable<BranchTrial["sales"]>["comparison"] } });

test("each visitor's record per arm, from that arm's visits and payments, the ones that differ first", () => {
  const rows = visitorRows(trial(
    [{ person: "gus", place: "cafe", arrived: 12, arrivedMinute: 431, served: 14, servedMinute: 435 }, { person: "ann", place: "cafe", arrived: 15, arrivedMinute: 440, left: 18 }],
    [{ person: "gus", place: "cafe", arrived: 12, arrivedMinute: 431, served: 14, servedMinute: 435 }, { person: "dev", place: "cafe", arrived: 16, arrivedMinute: 445 },
      { person: "max", place: "elsewhere", arrived: 11, arrivedMinute: 430 }],
    [pay("gus", 14, 3)], [pay("gus", 14, 3)]), "cafe", 10);
  assert.deepEqual(rows, [
    { person: "ann", a: "In 07:20, left unserved", b: "No visit", differs: true },
    { person: "dev", a: "No visit", b: "In 07:25, still inside at the end", differs: true },
    { person: "gus", a: "In 07:11, paid 3 after 4 min", b: "In 07:11, paid 3 after 4 min", differs: false },
  ]);
});

test("without Banking only who came is recorded, never service", () => {
  const plain: BranchTrial = { ...trial([], []), comparison: came([{ person: "gus", minute: 431 }], []) };
  delete plain.sales;
  assert.deepEqual(visitorRows(plain, "cafe", 10), [{ person: "gus", a: "In 07:11", b: "No visit", differs: true }]);
});

test("a visit begun before the moment is history, and a crowd arrival without an account still gets a row", () => {
  // The review's case: Gus came in before the moment and stayed; three crowd members came in during the window.
  const crowd = ["curb-errands.0", "curb-errands.3", "curb-errands.4"].map((person, i) => ({ person, minute: 440 + i }));
  const rows = visitorRows(trial([{ person: "gus", place: "cafe", arrived: 8, arrivedMinute: 430 }], [{ person: "gus", place: "cafe", arrived: 8, arrivedMinute: 430 }],
    [], [], crowd, crowd), "cafe", 10);
  assert.deepEqual(rows.map((row) => row.person), ["curb-errands.0", "curb-errands.3", "curb-errands.4"]);
  assert.equal(rows[0]!.a, "In 07:20, service not tracked");
});
