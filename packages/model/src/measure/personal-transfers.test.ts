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

test("a later repeat links the same sender, resolved account and sum across new decisions", () => {
  const second = { ...bank, tick: 59 }, again = { ...pay, tick: 59, params: { ...pay.params, action: "transfer 50 to Beatrice" } };
  const t = buildBehaviorTrace({ simSecondsPerTick: 1, durationSec: 60, worldEvents: [
    bank, pay, { ...bank, tick: 30, party: "c" }, { kind: "wake", tick: 58, agent: "a" }, second, again,
  ] });
  const found = auditBehavior(t).actions.personalTransfers;
  expect(found.summary).toMatchObject({ posted: 3, repeated: 0, laterMatches: 1, laterWithNewInput: 1 });
  expect(found.rows[2]).toMatchObject({ previous: null, laterMatch: { seq: 1, t: 1, gapSec: 58, newInput: true } });
  expect(observerTimeline(t).pairs.filter(p => p.label.includes("same amount to this account 58s later"))).toHaveLength(1);
  expect(get(bank, pay, { ...bank, tick: 2 }).rows.at(-1)?.laterMatch).toMatchObject({ gapSec: 1, newInput: false });
});

test("link only a valid, earlier posting and never count the same instant twice", () => {
  const later = { ...bank, tick: 5 };
  for (const changes of [{ agent: "d" }, { party: "c" }, { party: "" }, { sum: 20, action: "transfer 20 to Beatrice" }, { sum: -50 }]) {
    expect(get({ ...bank, ...changes }, pay, later).summary.laterMatches).toBe(0);
    expect(get(bank, pay, { ...later, ...changes }).summary.laterMatches).toBe(0);
  }
  const t = get(bank, pay, { kind: "wake", agent: "d", tick: 3 }, later, { ...pay, tick: 5 }, later);
  expect(t.summary).toMatchObject({ repeated: 1, laterMatches: 1, laterWithNewInput: 0 });
  expect(t.rows.at(-1)?.laterMatch).toBeNull();
  expect(get(later, bank).summary.laterMatches).toBe(0);
});
