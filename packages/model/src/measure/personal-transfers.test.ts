import { expect, test } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline, renderScreenplay } from "./index.ts";

const bank = { tick: 1, kind: "bank", agent: "a", to: "person", party: "b", from: "account", sum: 50, thing: "phone", action: "transfer 50 to Beatrice" };
const pay = { tick: 1, kind: "verb", agent: "a", verb: "use", ok: true, params: { thing: "phone", action: "transfer 50 to @bea" }, result: "Done: transfer 50 to Beatrice." };
const check = { ...pay, params: { thing: "phone", action: "check balance" }, result: "Your account holds 612." };
const trace = (...worldEvents: Record<string, unknown>[]) => buildBehaviorTrace({ worldEvents, simSecondsPerTick: 1, durationSec: 20 });
const get = (...events: Record<string, unknown>[]) => auditBehavior(trace(...events)).actions.personalTransfers;

test("a payment and its command appear once, two payments in one tick remain two", () => {
  const t = trace(check, bank, { ...check, agent: "d" }, pay, bank, pay);
  const found = auditBehavior(t).actions.personalTransfers;
  expect(found.summary).toMatchObject({ attempts: 2, refused: 0, posted: 2, paired: 2, repeated: 1, afterCheck: 1, unmatched: 0, unpairedCommands: 0 });
  expect(found.rows).toMatchObject([{ seq: 2, command: 4, party: "b", afterCheck: true, previous: null },
    { seq: 5, command: 6, party: "b", afterCheck: false, previous: 2 }]);
  expect(JSON.stringify(found)).not.toContain("612");
  const panel = renderScreenplay(t, { observableOnly: true });
  expect(panel.match(/transfers \$50 to b\b/gu)).toHaveLength(2);
  expect(panel).not.toContain("Done:");
  expect(panel).not.toContain("checkout");
  const timeline = observerTimeline(t);
  expect(timeline.summary.continuity.personalTransfers).toEqual(found.summary);
  expect(timeline.pairs.filter(p => p.label.includes("same payment again"))).toHaveLength(1);
});

test("a missing, refused, ambiguous or mismatched command cannot verify a debit", () => {
  expect(get(pay).summary).toMatchObject({ posted: 0, unpairedCommands: 1 });
  expect(get({ ...pay, ok: false, result: "Nobody called Bea." }).summary).toMatchObject({ attempts: 1, refused: 1, posted: 0, unpairedCommands: 0 });
  for (const patch of [{ ok: undefined }, { ok: false }, { agent: "d" }, { tick: 2 }, { result: "Done: transfer 50 to Gina." },
    { params: { ...pay.params, action: "transfer 10 to @bea" } }, { params: { ...pay.params, thing: "terminal" } }]) {
    const t = trace(bank, { ...pay, ...patch });
    expect(auditBehavior(t).actions.personalTransfers.summary).toMatchObject({ paired: 0, unmatched: 1 });
  }
  for (const run of [[bank, bank, pay], [bank, check, pay], [pay, bank], [bank, { ...pay, kind: "wake" }, pay]]) {
    expect(get(...run).summary.paired).toBe(0);
  }
  expect(renderScreenplay(trace(pay), { observableOnly: true })).toContain("Done: transfer");
});

test("keep other people, other sums, new times, wages and till settlements distinct", () => {
  for (const change of [{ party: "c" }, { party: "" }, { agent: "d" }, { tick: 2 }, { sum: 1 }, { sum: -50 }])
    expect(get(bank, pay, { ...bank, ...change }, pay).summary.repeated).toBe(0);
  expect(get({ ...bank, action: "wage" }, { ...bank, to: "place", action: "pay basket by debit" }).summary.posted).toBe(0);
  for (const patch of [{ ok: false }, { tick: 0 }, { agent: "d" }, { params: { ...check.params, thing: "machine" } }])
    expect(get({ ...check, ...patch }, bank, pay).summary.afterCheck).toBe(0);
  expect(get(check, { kind: "wake", agent: "a", tick: 1 }, bank, pay).summary.afterCheck).toBe(0);
});
