import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline, renderScreenplay } from "./index.ts";

type Data = Record<string, unknown>;
const event = (tick: number, kind: string, fields: Data) => ({ tick, kind, agent: "shopper", place: "flat", room: "kitchen", ...fields });
const taskId = "store", label = "fresh bread", spot = "kitchen";
const work = { taskId, thing: "table", action: "unpack groceries", durationSec: 3, agent: "partner" };
const purchase = event(1, "bank", { place: "shop", action: "pay basket in cash", goods: [{ label, count: 1 }] });
const drop = event(2, "leave-item", { spot, transferId: "door", count: 1, item: label });
const pickup = { ...drop, kind: "take", agent: "partner" };
const credit = event(6, "pantry", { homeId: "flat", taskId, agent: "partner", action: "pantry-restocked",
  sourceLabel: label, item: "bread", added: 1, remaining: 4 });
const packed = event(6, "unpacked", { agent: "partner", taskId, tracksStock: true, goods: [{ label, count: 1 }] });
const shelf = [purchase, drop, pickup, event(3, "used", work), event(6, "task_end", { ...work, status: "completed", expectsUnpack: true }), credit, packed];
const debit = event(9, "pantry", { homeId: "flat", taskId, action: "pantry-withdrawn", sourceLabel: label, item: "bread", removed: 1, remaining: 3 });
const take = event(9, "take", { pantryTask: taskId, item: label, spot, count: 1 });
const trace = (...events: Data[]) => buildBehaviorTrace({ worldEvents: [event(0, "arrive", {}), ...events], durationSec: 1900, simSecondsPerTick: 1 });
const storage = (...events: Data[]) => auditBehavior(trace(...events)).storage;

it("follows a stored purchase back to the shopper and on to a neighbor without creating a sale or a second receipt", () => {
  const offer = event(10, "hand", { item: label, spot, to: "neighbor", count: 1, transferId: "offer" });
  const receipt = event(11, "take", { item: label, spot, from: "shopper", agent: "neighbor", count: 1, transferId: "offer" });
  const input = trace(...shelf, debit, take, offer, receipt);
  const audit = auditBehavior(input);
  expect(audit.storage).toMatchObject({ verified: 1, errors: [], withdrawals: [{ agent: "shopper", item: label, valid: true }] });
  expect(audit.transfers).toMatchObject({ inconsistent: [], unmatched: [] });
  expect(audit.itemHistory).toHaveLength(1);
  expect(audit.itemHistory[0]?.steps.map(e => e.kind)).toEqual(["purchased", "deposited", "received", "unpacked", "retrieved", "received"]);
  expect(renderScreenplay(input, { observableOnly: true })).toContain("takes fresh bread from the pantry");
});

it("rejects inventory without a source, an unmatched debit, a wrong receipt, overdrawing or replaying the same package", () => {
  for (const edits of [
    [debit], [take], [take, debit], [debit, { ...take, place: "elsewhere" }], [debit, { ...take, spot: "doorway" }],
    [debit, { ...take, agent: "neighbor" }], [debit, { ...take, pantryTask: "other" }], [debit, { ...take, count: 2 }],
    [debit, { ...take, forAgent: "neighbor" }], [debit, { ...take, item: "whole milk" }],
    [{ ...debit, remaining: 4 }, take], [{ ...debit, removed: 2 }, take], [debit, take, { ...debit, remaining: 2 }, take],
  ]) expect(storage(...shelf, ...edits).errors.length, JSON.stringify(edits)).toBeGreaterThan(0);
  expect(storage(debit, take).errors.length).toBeGreaterThan(0);
});

it("shows a second shelf pick as a lead, without calling it payment, requiring a trip or inventing a repeat from another buyer", () => {
  const pick = event(15, "pick", { item: label, section: "bakery", place: "shop" });
  const list = (...more: Data[]) => auditBehavior(trace(...shelf, ...more)).review.repeatShopping;
  expect(list(pick)).toMatchObject({ linked: 1, other: 1, rows: [{ buyer: "shopper", storedBy: "partner", item: label, paid: false }] });
  expect(list(pick, { ...purchase, tick: 16 }).rows[0]?.paid).toBe(true);
  expect(list({ ...pick, agent: "neighbor" }, { ...pick, item: "whole milk" }, { ...pick, tick: 1807 }).rows).toEqual([]);
  expect(observerTimeline(trace(...shelf, pick)).pairs.some(r => r.label.includes("picks fresh bread again"))).toBe(true);
});

it("keeps the named parcel separate and requires an evidenced pickup before a new handoff", () => {
  const forAgent = "neighbor";
  const marked = shelf.map(e => e === purchase || e === packed ? { ...e, goods: [{ label, count: 1, forAgent }] }
    : e === drop || e === pickup ? { ...e, forAgent } : e);
  const offer = event(10, "hand", { item: label, spot, to: forAgent, count: 1, transferId: "give", forAgent });
  const receipt = event(11, "take", { item: label, spot, from: "shopper", agent: forAgent, count: 1, transferId: "give", forAgent });
  const audit = (...more: Data[]) => auditBehavior({ ...trace(...marked, ...more, offer, receipt), openingDeliveries: [] });
  const ok = audit({ ...debit, forAgent }, { ...take, forAgent });
  expect(ok.transfers.inconsistent).toEqual([]);
  expect(ok.itemHistory[0]?.last).toBe("received");
  expect(audit(debit, take).transfers.inconsistent.length).toBeGreaterThan(0);
  expect(audit({ ...debit, forAgent }).itemHistory[0]?.last).toBe("unpacked");
});

it("keeps a pending meal's portion unavailable, releases a cancelled claim and requires a usable recorded balance", () => {
  const low = [...shelf.slice(0, -2), { ...credit, remaining: 1 }, packed];
  const last = { ...debit, remaining: 0 };
  const eating = { taskId: "meal", agent: "neighbor", action: "eat", ingredient: "bread", thing: "table", durationSec: 10 };
  const start = event(7, "used", eating), stop = event(8, "task_end", { ...eating, status: "interrupted" });
  expect(storage(...low, start, last, take).withdrawals[0]?.valid).toBe(false);
  expect(storage(...low, start, stop, last, take).withdrawals[0]?.valid).toBe(true);
  expect(storage(...low, { ...last, remaining: -1 }, take).withdrawals[0]?.valid).toBe(false);
  expect(storage(...low, { ...last, remaining: null }, take).withdrawals[0]?.valid).toBe(false);
  expect(storage(...low.slice(0, -2), { ...credit, remaining: null }, packed, last, take).withdrawals[0]?.valid).toBe(false);
});

it("cannot reseal an opened carton when new eggs arrive", () => {
  const carton = "6 eggs";
  const store = (t: number, id: string) => [
    event(t - 3, "used", { ...work, taskId: id }),
    event(t, "task_end", { ...work, taskId: id, status: "completed", expectsUnpack: true }),
    { ...credit, tick: t, taskId: id, item: "eggs", added: 6, remaining: t === 6 ? 6 : 11, sourceLabel: carton },
    { ...packed, tick: t, taskId: id, goods: [{ label: carton, count: 1 }] },
  ];
  const back = (id: string, remaining: number) => [
    { ...debit, tick: 13, taskId: id, item: "eggs", removed: 6, remaining, sourceLabel: carton },
    { ...take, tick: 13, pantryTask: id, item: carton },
  ];
  const initial = store(6, "first");
  const used = event(7, "pantry", { action: "pantry-consumed", taskId: "cook", item: "eggs", remaining: 5, homeId: "flat" });
  expect(storage(...initial, ...back("first", 0)).errors).toEqual([]);
  expect(storage(...initial, used, ...store(12, "second"), ...back("first", 5)).withdrawals[0]?.valid).toBe(false);
  expect(storage(...initial, used, ...store(12, "second"), ...back("second", 5)).withdrawals[0]?.valid).toBe(true);
});
