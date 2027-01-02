import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, evaluateBehaviorPack, parseBehaviorPack } from "./index.ts";

const pack = parseBehaviorPack(`schema: noopolis.behavior-eval.v1
id: offers
name: Offers
rules:
  - { id: custody, name: receipt, category: action, kind: distribution, metric: transfer-integrity, gate: true, stream: action }
`);
const offer = { tick: 0, kind: "hand", place: "flat", agent: "a", to: "b", item: "milk", transferId: "m" };
const take = { ...offer, tick: 50, kind: "take", agent: "b", to: "", from: "a" };
const change = { tick: 15, kind: "spot", place: "flat", agent: "b", spot: "living room" };
const back = { ...change, tick: 35, spot: "kitchen" };
function check(...worldEvents: Record<string, unknown>[]) {
  const t = buildBehaviorTrace({ worldEvents: [{ tick: 0, kind: "arrive", agent: "a", place: "flat" }, ...worldEvents],
    simSecondsPerTick: 1, durationSec: 400 });
  const evidence = auditBehavior(t).transfers;
  return { passed: evaluateBehaviorPack(pack, t).passed, received: evidence.records.filter(r => r.receivedBy).length };
}

it("an offer ends when either participant moves, even on a round trip or at the instant of receipt", () => {
  for (const agent of ["a", "b"]) {
    expect(check(offer, { ...change, agent }, { ...back, agent }, take)).toEqual({ passed: false, received: 0 });
    expect(check(offer, { ...change, tick: 50, agent }, take)).toEqual({ passed: false, received: 0 });
    expect(check(offer, take, { ...change, tick: 50, agent })).toEqual({ passed: true, received: 1 });
  }
  expect(check(offer, { ...change, agent: "c" }, take).passed).toBe(true);
  expect(check(offer, change, back, { ...offer, tick: 42, transferId: "new" }, { ...take, transferId: "new" }).passed).toBe(true);
});

it("expires on the third clock minute change, while deposited items remain available", () => {
  for (const tick of [0, 59]) {
    expect(check({ ...offer, tick }, { ...take, tick: 179 }).passed).toBe(true);
    expect(check({ ...offer, tick }, { ...take, tick: 180 })).toEqual({ passed: false, received: 0 });
  }
  expect(check({ ...offer, kind: "leave-item", to: "", spot: "fridge" }, change, back,
    { ...take, from: "", spot: "fridge", tick: 350 })).toEqual({ passed: true, received: 1 });
});
