import { expect, it } from "vitest";
import { buildBehaviorTrace, observerTimeline } from "./index.ts";
import { transferEvidence } from "./interaction-continuity.ts";

const wake = { agent: "alma", tick: 10, kind: "wake", place: "home" };
const offer = { ...wake, kind: "hand", to: "diego", item: "phone", itemId: "phone-d", transferId: "t" };
const end = { ...wake, kind: "decided", outcome: "hand" };
const put = { ...wake, kind: "leave-item", spot: "table", item: offer.item, itemId: offer.itemId, transferId: "d" };
const move = { ...wake, kind: "spot", spot: "door" };
const accept = { ...offer, agent: "diego", kind: "take", from: "alma", to: "" };
const say = { ...wake, kind: "say", text: "Your phone." };
const trace = (...worldEvents: Record<string, unknown>[]) =>
  buildBehaviorTrace({ worldEvents, durationSec: 60, simSecondsPerTick: 1 });
const check = (...events: Record<string, unknown>[]) => transferEvidence(trace(...events)).offerWindows;

it("notices the offered phone set down before Diego can respond, including speech and a later surface pickup", () => {
  const t = trace(wake, offer, say, put, move, end, { ...wake, agent: "diego", tick: 13 },
    { ...accept, tick: 13, transferId: "d", from: "", spot: "table" });
  const { offerWindows, inconsistent, records } = transferEvidence(t);
  expect(offerWindows).toMatchObject({ totals: { offers: 1, measured: 1, spoke: 1, putDown: 1, moved: 0, withoutWake: 1 },
    withdrawn: [{ nextWakeSec: 3, recipientWoke: false }] });
  expect(inconsistent).toEqual([]);
  expect(records.map(r => r.status)).toEqual(["no-recorded-receipt", "received"]);
  expect(observerTimeline(t).pairs.some(p => p.label.includes("no intervening recipient wake"))).toBe(true);
});

it("requires an open, bounded decision and respects order within a second", () => {
  expect(check(wake, offer, { ...wake, agent: "diego" }, move, end).totals).toMatchObject({ moved: 1, withoutWake: 0 });
  expect(check(wake, offer, end, wake, move, end).withdrawn).toHaveLength(0);
  for (const t of [trace(offer, move, end), trace(wake, offer, move), trace(wake, end, offer, move, end),
    trace(wake, offer, wake, move, end)]) expect(transferEvidence(t).offerWindows.totals.measured).toBe(0);
});

it("does not infer withdrawal from a shared label or a move after acceptance", () => {
  expect(check(wake, offer, accept, move, end).withdrawn).toHaveLength(0);
  expect(check(wake, offer, { ...put, itemId: "phone-a" }, end).totals).toMatchObject({ putDown: 0, ambiguousDeposits: 0 });
  expect(check(wake, offer, { ...put, itemId: undefined }, end).totals).toMatchObject({ putDown: 0, ambiguousDeposits: 1 });
  expect(transferEvidence(trace(wake, offer, put, end, accept)).inconsistent).toMatchObject([{ kind: "take" }]);
});
