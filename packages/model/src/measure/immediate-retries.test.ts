import { expect, test } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";

const offer = { tick: 1, kind: "verb", agent: "a", verb: "hand", params: { item: "book", to: "@b" },
  ok: true, result: "You hold out book to B." };
const again = { ...offer, ok: false, result: "You are already holding that out. It stays with you until they take it." };
const check = { ...offer, verb: "use", params: { thing: "phone", action: "check balance" }, result: "Your account holds 265." };
const trace = (...worldEvents: Record<string, unknown>[]) => buildBehaviorTrace({ worldEvents, simSecondsPerTick: 1, durationSec: 10 });
const get = (...rows: Record<string, unknown>[]) => auditBehavior(trace(...rows)).actions.immediateRetries;

test("one pending offer can generate several refused retries without a second actual offer", () => {
  const t = trace(offer, { ...offer, agent: "c" }, again, again, { ...again, tick: 2 });
  const found = auditBehavior(t).actions.immediateRetries;
  expect(found.summary).toMatchObject({ commands: 5, hands: 5, open: 2, balances: 0, resolutionSec: 1 });
  expect(found.rows).toMatchObject([{ kind: "open offer", first: 1, next: 3 }, { first: 1, next: 4 }]);
  expect(observerTimeline(t).summary.continuity.immediateRetries).toEqual(found.summary);
  expect(observerTimeline(t).pairs.filter(p => p.label.includes("already offered"))).toHaveLength(2);
});

test("exclude deposits, changes of recipient, unrelated refusals and old or ambiguous outcomes", () => {
  const deposit = { ...offer, result: "You leave bread in the kitchen." };
  for (const run of [[deposit, deposit], [deposit, again], [again, offer], [again, again],
    [offer, { ...again, params: { item: "book", to: "@c" } }], [offer, { ...again, agent: "c" }],
    [offer, { ...again, result: "You do not hold book." }], [{ ...offer, ok: undefined }, again],
    [offer, { ...again, ok: undefined }], [offer, { ...again, params: {} }]]) expect(get(...run).rows).toEqual([]);
});

test("two consecutive repeats after the same balance count twice, with no amount in the finding", () => {
  const report = get(check, check, check);
  expect(report.summary).toMatchObject({ balances: 3, unchanged: 2, open: 0 });
  expect(report.rows).toMatchObject([{ first: 1, next: 2 }, { first: 2, next: 3 }]);
  expect(JSON.stringify(report)).not.toContain("265");
  for (const fields of [{ result: "Your account holds 125." }, { result: "" }, { ok: false }, { tick: 2 },
    { params: { thing: "bank", action: "check balance" } }, { params: { thing: "phone", action: "pay" } }])
    expect(get(check, { ...check, ...fields }).rows).toEqual([]);
});

test("compare full parameter sets, preserve other actors, and count overlap with open offers explicitly", () => {
  const other = { ...again, agent: "d" };
  const reordered = { ...again, params: { to: "@b", item: "book" } };
  const t = trace(offer, again, other, reordered, other, again);
  const found = auditBehavior(t).actions.immediateRetries;
  expect(found.refusals).toMatchObject([{ first: 2, next: 4 }, { first: 3, next: 5 }, { first: 4, next: 6 }]);
  expect(found.summary).toMatchObject({ refused: 5, comparable: 5, repeatedRefusals: 3, alsoOpen: 2, open: 3 });
  expect(observerTimeline(t).pairs.filter(p => p.label.includes("same refusal"))).toHaveLength(3);
});

test("break links on success, different replies, missing evidence, resets and actor decisions", () => {
  const go = { ...again, verb: "go", params: { to: "bathroom" }, result: "The door is shut." };
  expect(get(go, go, go).refusals).toHaveLength(2);
  for (const between of [{ ...go, ok: true }, { ...go, ok: undefined }, { ...go, result: "Away." },
    { ...go, params: null }, { ...go, params: { to: 42 } }, { ...go, kind: "session" }, { ...go, kind: "wake" },
    { ...go, kind: "decided" }]) expect(get(go, between, go).refusals).toHaveLength(0);
  expect(get(go, { ...go, tick: 3 }).refusals).toHaveLength(0);
  const unstamped = { ...go, tick: undefined };
  expect(get(unstamped, unstamped).summary).toMatchObject({ comparable: 0, refused: 2, repeatedRefusals: 0 });
  expect(get(go, check, go).refusals).toHaveLength(1);
});

test("use exact message fields for comparison without putting them into a report", () => {
  const refused = { ...again, verb: "say", params: { text: "private wording", on: "phone" }, result: "Nobody called PrivateName." };
  const other = { ...refused, params: { text: "different content", on: "phone" } };
  const r = get(refused, other, refused);
  expect(r.refusals).toMatchObject([{ verb: "say", first: 1, next: 3 }]);
  expect(JSON.stringify(r)).not.toMatch(/private|content|phone/i);
});

test("a second accepted movement needs its own time, even after a successful local action", () => {
  const table = { ...offer, verb: "go", params: { to: "kitchen table" }, result: "You are at the kitchen table." };
  const leave = { ...offer, verb: "leave", params: {}, result: "You step out." };
  const other = { ...table, agent: "b" };
  const t = trace(table, check, other, { ...leave, ok: false }, leave, table);
  const found = auditBehavior(t).actions.immediateRetries;
  expect(found.summary).toMatchObject({ acceptedMoves: 4, comparableMoves: 4, additionalMoves: 2 });
  expect(found.moves).toMatchObject([{ agent: "a", first: 1, next: 5 }, { agent: "a", first: 5, next: 6 }]);
  expect(observerTimeline(t).pairs.filter(p => p.label.includes("another movement"))).toHaveLength(2);
  for (const before of [{ ...table, ok: false }, { ...table, ok: undefined }, { ...table, tick: 0 }, other,
    { ...table, effect: "wait" }, { ...table, tick: undefined }]) expect(get(before, leave).moves).toEqual([]);
  for (const kind of ["session", "wake", "decided"]) expect(get(table, { tick: 1, agent: "a", kind }, leave).moves).toEqual([]);
  const wait = { tick: 1, agent: "a", kind: "wait", for: "@someone" };
  expect(get(wait, table, leave).summary).toMatchObject({ acceptedMoves: 1, additionalMoves: 0 });
});

function display(tick: number, round: number, result = check.result, thing = "phone"): [Record<string, unknown>, Record<string, unknown>] {
  return [{ kind: "balance", tick, agent: "a", thing },
    { ...check, tick, round, params: { ...check.params, thing }, result }];
}

test("a second on the clock cannot hide the same account display in consecutive responses", () => {
  const wake = { kind: "wake", agent: "a", tick: 1 };
  const rows = [wake, ...display(1, 3), { ...offer, agent: "b" }, ...display(2, 4), ...display(3, 5)];
  const report = get(...rows);
  expect(report.summary.unchanged).toBe(0);
  expect(report.summary.displays).toEqual({ confirmed: 3, consecutive: 2, same: 2, laterTick: 2, changed: 0 });
  expect(report.displays).toMatchObject([{ earlier: 1, t: 2, first: 3, next: 6 }, { earlier: 2, t: 3, first: 6, next: 8 }]);
  expect(JSON.stringify(report.displays)).not.toContain("265");
  const timeline = observerTimeline(trace(...rows));
  expect(timeline.pairs.filter(p => p.label.includes("same account display"))).toHaveLength(2);
  const together = get(...rows.map(e => ({ ...e, tick: 1 })));
  expect(together.summary.unchanged).toBe(2);
  expect(together.summary.displays).toMatchObject({ consecutive: 2, same: 2, laterTick: 0 });
});

test("distinguish a changed display, a fresh look and incomplete evidence from a repeated check", () => {
  const wake = { kind: "wake", agent: "a", tick: 1 };
  const start = [wake, ...display(1, 3)];
  const changed = "Your account holds 265. Your credit card owes 4 of its 100 limit.";
  expect(get(...start, ...display(2, 4, changed)).summary.displays).toMatchObject({ changed: 1, consecutive: 1, same: 0 });
  const again = display(2, 4);
  for (const more of [
    [wake, ...again], [{ ...wake, kind: "decided" }, ...again], [{ kind: "session" }, ...again], [offer, ...again],
    [again[1]], [again[0]], [again[0], { ...again[1], ok: false }], [again[0], { ...again[1], ok: undefined }],
    [again[0], { ...again[1], params: { ...check.params, thing: "ATM" } }], display(2, 4, check.result, "ATM"),
    display(2, 4, ""), display(2, 4, "Your account holds ..."), display(0, 4), display(2, 3), display(2, 5),
  ]) expect(get(...start, ...more).summary.displays.consecutive).toBe(0);
  expect(get(...display(1, 3), ...again).summary.displays.consecutive).toBe(0);
});
