import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace } from "./index.ts";
import { TRACE_METRICS } from "./behavior-invariants.ts";

const parcel = { item: "milk", forAgent: "p", count: 1 };
const stock = { tick: 0, kind: "delivery-stock", items: [{ ...parcel, owner: "q" }] };
const hand = { tick: 2, kind: "hand", agent: "q", to: "r", transferId: "a", ...parcel };
const take = { tick: 4, kind: "take", agent: "r", from: "q", transferId: "a", ...parcel };
const deposit = { tick: 6, kind: "leave-item", agent: "r", spot: "table", transferId: "b", ...parcel };
const pickup = { tick: 9, kind: "take", agent: "p", spot: "table", transferId: "b", ...parcel };
const store = { tick: 14, kind: "unpacked", agent: "p", goods: [{ label: "milk", count: 1, forAgent: "p" }] };
const trace = (...worldEvents: Record<string, unknown>[]) =>
  buildBehaviorTrace({ worldEvents: worldEvents.map(e => ({ place: "flat", ...e })), simSecondsPerTick: 1, durationSec: 30 });
const metric = (...worldEvents: Record<string, unknown>[]) => TRACE_METRICS["transfer-integrity"](trace(stock, ...worldEvents));

it("conserves a labelled unit from initial stock through another person and a table", () => {
  const events = [hand, take, deposit, pickup, store];
  expect(metric(...events).ok).toBe(true);
  expect(auditBehavior(trace(stock, ...events)).transfers.deliveries).toMatchObject({ recorded: true, checked: 5, errors: [] });
  expect(metric(...events, { ...store, tick: 16 }).ok).toBe(false);
  expect(metric(hand, deposit).ok).toBe(false);
  expect(metric(hand, take, deposit, store).ok).toBe(false);
  expect(metric(hand, take, deposit, pickup, { ...store, agent: "q" }).ok).toBe(false);
  expect(metric(stock, hand, take).ok).toBe(false);
});

it("does not credit matching receipts if quantity exceeds custody or if the giver already let go", () => {
  const large = [{ ...hand, count: 2 }, { ...take, count: 2 }];
  expect(metric(...large).ok).toBe(false);
  expect(auditBehavior(trace(stock, ...large)).transfers.records[0]?.status).toBe("no-recorded-receipt");
  const second = { ...hand, transferId: "new", to: "s" };
  expect(metric(hand, second, take).ok).toBe(true);
  expect(metric(hand, second, take, { ...take, agent: "s", tick: 5, transferId: "new" }).ok).toBe(false);
});

it("leaves legacy traces without an opening inventory unverified for this check", () => {
  expect(auditBehavior(trace(hand, take)).transfers.deliveries).toEqual({ recorded: false, checked: 0, errors: [] });
  expect(auditBehavior(trace({ ...stock, items: [] }, hand, take)).transfers.inconsistent).toHaveLength(2);
});
