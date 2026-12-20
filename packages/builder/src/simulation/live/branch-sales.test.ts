import assert from "node:assert/strict";
import { test } from "vitest";
import type { Payment } from "@noopolis/model";
import { clipSales, compareSales, liveMoneyOf, serviceAt, type ArmSales, type ArmVisit } from "./branch-sales.ts";

const arm = (visits: ArmVisit[], tills: ArmSales["tills"] = []): ArmSales => ({ banking: true, forked: { run: "r", session: 1, tick: 10 }, opening: { "place:cafe": 0 }, before: [], wagesBefore: [], payments: [], wages: [],
  sessions: 0, problems: [], tills, tillTrail: [], visits, from: 10, to: 20 });
const sale = (id: string, tick: number, sellerBalance: number): Payment => ({ id, session: 1, tick, minute: 420 + tick, time: "07:00", place: "cafe", buyer: "gus",
  seller: "place:cafe", amount: 3, method: "debit", item: "espresso", sellerBalance, buyerBalance: 597 });
const visit = (person: string, arrived: number, served?: number, left?: number): ArmVisit =>
  ({ person, place: "cafe", arrived, arrivedMinute: arrived, ...(served !== undefined && { served, servedMinute: served }), ...(left !== undefined && { left }) });

test("service counts the visits that began in the window, and only outcomes inside it", () => {
  const tally = serviceAt(arm([
    visit("before", 5, 12),         // began before the window: not counted
    visit("ana", 10, 13),           // served after 3 minutes
    visit("bo", 11, 12),            // served after 1 minute
    visit("cy", 12, undefined, 15), // left unserved
    visit("di", 14),                // still waiting at the end
    visit("ed", 18, 25),            // served only after the window closed: still waiting in it
    visit("late", 20, 21),          // began as the window closed: not counted
  ]), "cafe");
  assert.deepEqual(tally, { visits: 5, served: 2, waits: [3, 1], medianWait: 2, leftUnserved: 1, waiting: 2 });
});

test("a till that moved by more than its sales and wages is a fault", () => {
  const bad = arm([], [{ till: "place:cafe", start: 500, end: 510, taken: 6, paid: 0 }]), good = arm([], [{ till: "place:cafe", start: 500, end: 506, taken: 6, paid: 0 }]);
  assert.deepEqual(compareSales(good, good, "cafe").faults, []);
  assert.match(compareSales(good, bad, "cafe").faults.join(" "), /B: place:cafe moved 10 but took 6/);
});

test("a window cut short counts only the ticks both arms reached, and its tills reconcile at the cut", () => {
  // A runs the whole window and sells at 12 and 18; B stopped at tick 15 having sold at 12. Only up to 15 compares.
  const full: ArmSales = { ...arm([visit("gus", 11, 12), visit("dev", 17, 18)], [{ till: "place:cafe", start: 506, end: 512, taken: 6, paid: 0 }]),
    payments: [sale("pay-3", 12, 509), sale("pay-4", 18, 512)], tillTrail: [[12, "place:cafe", 509], [18, "place:cafe", 512]] };
  const cut = clipSales(full, 15);
  assert.deepEqual(cut.payments.map((p) => p.id), ["pay-3"], "the sale at 18 is past the shared window");
  assert.deepEqual(cut.tills, [{ till: "place:cafe", start: 506, end: 509, taken: 3, paid: 0 }]);
  assert.equal(cut.to, 15);
  assert.deepEqual(cut.visits.map((v) => v.person), ["gus"], "no arrival from past the cut stays in the visit list");
  assert.deepEqual(serviceAt(cut, "cafe"), { visits: 1, served: 1, waits: [1], medianWait: 1, leftUnserved: 0, waiting: 0 }, "Dev came in after the cut");
  const b = clipSales({ ...full, payments: [sale("pay-3", 12, 509)], tillTrail: [[12, "place:cafe", 509]], tills: [{ till: "place:cafe", start: 506, end: 509, taken: 3, paid: 0 }], to: 15 }, 15);
  const c = compareSales(cut, b, "cafe");
  assert.deepEqual(c.faults, []);
  assert.deepEqual([c.place.a.sum, c.place.b.sum], [3, 3], "no A sale from the unmatched tail");
});

test("arms opened on different moments of the run are not comparable", () => {
  const other = { ...arm([]), forked: { run: "r", session: 0, tick: 10 } };
  assert.match(compareSales(arm([]), other, "cafe").faults.join(" "), /different moments of the run/);
});

test("the run's money parses whole or not at all", () => {
  const money = { run: "r", banking: true, tick: 62, session: 1, next: 2, payments: [sale("pay-1", 52, 503)], accounts: { "place:cafe": { balance: 506, owed: 0, limit: 0 } }, cash: { gus: 0 } };
  assert.equal(liveMoneyOf(money)?.accounts["place:cafe"]?.balance, 506);
  assert.equal(liveMoneyOf({ ...money, accounts: { "place:cafe": { balance: 506 } } }), null, "an account without its owed and limit");
  assert.equal(liveMoneyOf({ ...money, payments: [{ id: "pay-1" }] }), null, "a receipt that does not parse");
  assert.equal(liveMoneyOf({ ...money, session: undefined }), null);
});
