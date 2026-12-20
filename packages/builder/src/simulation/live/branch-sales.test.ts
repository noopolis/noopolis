import assert from "node:assert/strict";
import { test } from "vitest";
import { compareSales, serviceAt, type ArmSales, type ArmVisit } from "./branch-sales.ts";

const arm = (visits: ArmVisit[], tills: ArmSales["tills"] = []): ArmSales => ({ banking: true, opening: { "place:cafe": 0 }, before: [], wagesBefore: [], payments: [], wages: [],
  sessions: 0, problems: [], tills, visits, from: 10, to: 20 });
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
