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
