import assert from "node:assert/strict";
import { test } from "vitest";
import { emptySociety, type Payment, type Team } from "@noopolis/model";
import type { ArmSales, BranchTrial, SimEvent } from "../../simulation/live/index.ts";
import { armInstruments } from "./branch-instruments.ts";

const team = { id: "cafe", name: "Cafe" } as Team;
const sale = (id: string, tick: number): Payment => ({ id, session: 0, tick, minute: tick, time: "07:00", place: "cafe", buyer: "gus", seller: "place:cafe",
  amount: 3, method: "debit", sellerBalance: 503, buyerBalance: 597 });
const sales = (payments: Payment[], before: Payment[] = []): ArmSales => ({ banking: true, forked: { run: "r", session: 0, tick: 10 }, opening: {}, before, wagesBefore: [],
  payments, wages: [], sessions: 0, problems: [], tills: [], tillTrail: [], visits: [], from: 10, to: 14 });
// Each reading carries its vitals already, as an engine that sends them does, so none is worked out here.
const readings = (ticks: number[]): BranchTrial["readings"]["a"] => ticks.map((tick) => ({ tick, time: "07:00", agents: [{ id: "gus", place: "cafe", moving: false }], vitals: {},
  needs: { localMinute: 420 + tick, agents: [] } }));
const society = emptySociety("Branch instruments");
const trial = (a: number[], b: number[], shared: number, money?: { a: ArmSales; b: ArmSales }): BranchTrial => ({ seed: "s", readings: { a: readings(a), b: readings(b) }, transmissions: { a: [], b: [] },
  comparison: { coverage: { shared } } as BranchTrial["comparison"], ...(money && { sales: { ...money, comparison: {} as NonNullable<BranchTrial["sales"]>["comparison"] } }) });

test("each arm's instruments cover the matched ticks only, with the fork tick's receipt as history and no measure read as zero", () => {
  // Gus's receipt at the fork tick 10 is the run's; arm A sells at 12 and at 14, past the 3 ticks both reached.
  const fork = sale("pay-1", 10);
  const read = armInstruments(trial([10, 11, 12], [10, 11, 12], 3, { a: sales([sale("pay-2", 12), sale("pay-3", 14)], [fork]), b: sales([], [fork]) }), society, team, 10);
  assert.equal(read.to, 12);
  assert.equal(read.matched, true);
  assert.deepEqual(read.spending.map((arm) => arm.coverage === "measured" && [arm.count, arm.amount, arm.outside.after]), [[1, 3, 1], [0, 0, 0]], "A one sale, B a measured zero");
  assert.ok(read.spread.every((arm) => arm.coverage === "empty"), "each arm keeps a bulletin ledger; with no bulletin it is a measured nothing");
  assert.ok(read.measures.every((arm) => arm.coverage !== "none"));
});

test("no money record, no frames or different interior ticks are flagged, never compared", () => {
  const unmatched = armInstruments(trial([10, 11, 13], [10, 12, 13], 4), society, team, 10);
  assert.equal(unmatched.matched, false, "the same first, last and count over different ticks is not a match");
  assert.ok(unmatched.spending.every((arm) => arm.coverage === "none"), "no payment record is unavailable, not zero");
  const empty = armInstruments(trial([], [10], 1), society, team, 10);
  assert.equal(empty.measures[0]?.coverage, "none");
  assert.equal(empty.matched, false);
});

test("Spread keeps missing, empty and measured apart: a reversed window, no bulletin, and a bulletin that reached one home of three", () => {
  const value = (extra: Record<string, unknown> = {}) => ({ id: "what-if-bulletin", channel: "tv", scheduledMinute: 437, minute: 437, ...extra });
  const tv: SimEvent[] = [
    { kind: "transmission.origin", actor: "City newsroom", event_id: "transmission:what-if-bulletin:origin", payload: { tick: 11, content: "Open now", value: value({ audience: ["dev", "gus", "max"], sender: "City newsroom", issuedMinute: 432 }) } },
    ...["dev", "gus", "max"].map((who): SimEvent => ({ kind: "transmission.delivered", actor: who, event_id: "transmission:what-if-bulletin:delivered:" + who,
      cause_event_ids: ["transmission:what-if-bulletin:origin"], payload: { tick: 11, content: "Open now", value: value({ place: "home-" + who }) } })),
    { kind: "transmission.received", actor: "dev", event_id: "transmission:what-if-bulletin:received:dev", cause_event_ids: ["transmission:what-if-bulletin:delivered:dev"],
      payload: { tick: 11, content: "Open now", value: value({ place: "home-dev", basis: "presence" }) } },
  ];
  const aired = { ...trial([10, 11, 12], [10, 11, 12], 3), transmissions: { a: [], b: tv } };
  const [a, b] = armInstruments(aired, society, team, 10).spread;
  assert.equal(a?.coverage, "empty", "no bulletin in A is a measured nothing");
  assert.ok(b?.coverage === "measured", "B's bulletin is measured");
  const row = b.view.rows[0]!;
  assert.deepEqual([row.tracked, row.exposed.map((x) => x.person)], [3, ["dev"]], "one of three reached at home");
  const reversed = armInstruments({ ...aired, comparison: { coverage: { shared: 0 } } as BranchTrial["comparison"] }, society, team, 10).spread;
  assert.deepEqual(reversed.map((arm) => arm.coverage), ["none", "none"], "no window read is not measured, never empty");
});
