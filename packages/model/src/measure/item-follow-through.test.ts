import { expect, it } from "vitest";
import { buildBehaviorTrace, auditBehavior } from "./index.ts";

const at = (tick: number, kind: string, extras: Record<string, unknown>) =>
  ({ tick, kind, agent: "p", place: "flat", ...extras });
const log = (events: Record<string, unknown>[]) => auditBehavior(buildBehaviorTrace({
  worldEvents: [at(0, "arrive", { place: "shop" }), ...events], durationSec: 600, simSecondsPerTick: 1,
}));
const basket = at(10, "bank", { place: "shop", action: "pay basket by debit card", sum: 100,
  goods: [{ label: "milk", count: 2, note: "for neighbor" }, { label: "flour", count: 1 }] });
const drop = at(30, "leave-item", { item: "milk", transferId: "drop", spot: "doorway", count: 1 });
const take = at(65, "take", { agent: "q", item: "milk", transferId: "drop", spot: "doorway", count: 1 });

it("distinguishes an item at a doorway from a matched pickup and later unpacking", () => {
  const open = log([basket, drop]).itemHistory;
  expect(open.map(row => [row.item, row.count, row.last])).toEqual([
    ["milk", 1, "deposited"], ["flour", 1, "purchased"], ["milk", 1, "purchased"],
  ]);
  expect(open[0]).toMatchObject({ source: "ledger", note: "for neighbor", observedAfterSec: 570 });
  expect(log([basket, drop, { ...take, transferId: "another" }]).itemHistory).toEqual(open);
  const received = log([basket, drop, take, at(220, "unpacked", { agent: "q", goods: [{ label: "milk", count: 1 }] })]);
  expect(received.itemHistory[0]?.steps.map(r => [r.kind, r.agent])).toEqual([
    ["purchased", "p"], ["deposited", "p"], ["received", "q"], ["unpacked", "q"],
  ]);
  expect(received.itemHistory[0]).toMatchObject({ last: "unpacked", elapsedSec: 210 });
  expect(received.itemHistory[2]).toMatchObject({ last: "purchased", count: 1 });
  const mismatch = log([basket, drop, { ...take, count: 2 }]);
  expect(mismatch.transfers.inconsistent).toHaveLength(1);
  expect(mismatch.itemHistory).toEqual(open);
  expect(log([basket, drop, { ...take, spot: "bathroom" }]).itemHistory).toEqual(open);
});

it("links an older receipt by printed label with weaker provenance and never counts an open offer as delivered", () => {
  const pay = at(15, "bank", { item: "2x flour, reserved whole milk (for Emma)", action: "pay basket in cash", sum: 50 });
  const offer = at(20, "hand", { item: "whole milk", transferId: "offer", to: "q" });
  const receipt = at(21, "take", { agent: "q", from: "p", item: "whole milk", transferId: "offer" });
  const opened = log([pay, offer]).itemHistory;
  expect(opened[0]).toMatchObject({ item: "flour", count: 2, source: "printed" });
  expect(opened[1]).toMatchObject({ item: "whole milk", note: "for Emma", last: "purchased" });
  expect(log([pay, offer, { ...receipt, agent: "r" }]).itemHistory).toEqual(opened);
  expect(log([pay, offer, receipt]).itemHistory[1]).toMatchObject({ last: "received", elapsedSec: 6 });
});

it("keeps an accepted drink open until consumed, passed on or set down", () => {
  const cup = "cup of mate";
  const accepted = [at(1, "hand", { item: cup, to: "q", transferId: "offer" }),
    at(10, "take", { item: cup, agent: "q", from: "p", transferId: "offer" })];
  const drink = at(15, "verb", { agent: "q", verb: "use", params: { action: "drink", thing: "mate" }, ok: true });
  const put = at(16, "leave-item", { agent: "q", item: cup, transferId: "deposit", spot: "table" });
  expect(log(accepted).itemHistory[0]).toMatchObject({ last: "received", observedAfterSec: 590 });
  expect(log([...accepted, { ...drink, ok: false }]).itemHistory[0]?.last).toBe("received");
  expect(log([...accepted, drink]).itemHistory[0]).toMatchObject({ last: "drunk", elapsedSec: 5 });
  expect(log([...accepted, put]).itemHistory[0]?.last).toBe("deposited");
});
