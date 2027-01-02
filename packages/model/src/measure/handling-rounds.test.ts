import { expect, test } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";

type Row = Record<string, unknown>;
const row = (kind: string, extra: Row = {}) => ({ kind, agent: "a", tick: 2, ...extra });
const wake = row("wake");
const take = (item: string, round: number): [Row, Row] => [row("take", { item }), row("verb", { verb: "take", params: { item }, ok: true, round })];
const balance = (round: number): [Row, Row] => [row("balance", { thing: "phone" }), row("verb", { verb: "use",
  params: { thing: "phone", action: "check balance" }, ok: true, round })];
const transfer: [Row, Row] = [row("bank", { to: "person", party: "b", thing: "phone", action: "transfer 10 to Bea", sum: 10 }),
  row("verb", { verb: "use", params: { action: "transfer 10 to @b", thing: "phone" }, ok: true, round: 4 })];
const later = (rows: Row[], tick = 3) => rows.map(e => ({ ...e, tick }));
const trace = (worldEvents: Row[], simSecondsPerTick = 1) => buildBehaviorTrace({ worldEvents, simSecondsPerTick });
const get = (rows: Row[], step = 1) => auditBehavior(trace(rows, step)).actions.handlingRounds;

test("separates later model responses from several effects in a single batch or a fresh decision", () => {
  const t = trace([wake, ...take("coffee", 1), ...take("book", 2), ...take("phone", 2), row("decided"),
    wake, ...balance(3), ...transfer, ...later([row("decided"), wake, ...take("cash", 7), ...balance(8)])]);
  const found = auditBehavior(t).actions.handlingRounds;
  expect(found.summary).toMatchObject({ recorded: 7, confirmed: 7, bins: 2, multiple: 2, extra: 5,
    newRound: 3, sameRound: 1, newWake: 1, unknown: 0, adjacent: 1, resolutionSec: 1 });
  expect(found.rows[0]).toMatchObject({ agent: "a", steps: [{ kind: "take", seq: 2, command: 3, round: 1 },
    { kind: "take", seq: 4 }, { kind: "take", seq: 6 }, { kind: "balance", seq: 10 }, { kind: "transfer", seq: 12 }] });
  const timeline = observerTimeline(t);
  expect(timeline.summary.continuity.handlingRounds).toEqual(found.summary);
  expect(timeline.pairs.some(p => p.label.includes("5 object or account actions"))).toBe(true);
});

test("counts putting a product back and picking another in the same second", () => {
  const back: [Row, Row] = [row("return-item", { item: "whole milk" }), row("verb", { verb: "hand", params: { item: "whole milk", to: "shelf" }, ok: true, round: 26 })];
  const pick: [Row, Row] = [row("pick", { item: "house milk" }), row("verb", { verb: "take", params: { item: "house milk" }, ok: true, round: 27 })];
  const found = get([wake, ...back, ...pick]);
  expect(found.summary).toMatchObject({ recorded: 2, confirmed: 2, bins: 1, multiple: 1, extra: 1, newRound: 1 });
  expect(found.rows[0]?.steps).toMatchObject([{ kind: "return-item", item: "whole milk" }, { kind: "pick", item: "house milk" }]);
  expect(get([wake, ...back, ...later(pick)]).summary).toMatchObject({ confirmed: 2, multiple: 0, adjacent: 1 });
  const collect = (action: string): Row[] => [row("pick", { item: "flour" }), row("verb", { verb: "use", params: { thing: "checkout till", action }, ok: true, round: 28 })];
  expect(get([wake, ...collect("collect reserved flour")]).summary.confirmed).toBe(1);
  for (const rows of [collect("pay basket with cash"), [back[0], { ...back[1], ok: false }], [back[0], pick[1]], [pick[0], back[1]], [back[0], ...pick]])
    expect(get([wake, ...rows]).summary).toMatchObject({ confirmed: 0, multiple: 0 });
});

test("requires actual effects and unambiguous commands by the same actor with explicit outcomes", () => {
  const [item, cmd] = take("apple", 1);
  for (const rows of [[item], [item, { ...cmd, ok: false }], [item, { ...cmd, ok: undefined }],
    [item, { ...cmd, agent: "b" }], [item, ...later([cmd])], [item, wake, cmd], [item, row("decided"), cmd],
    [item, item, cmd], [item, ...balance(2)], [item, row("verb", { verb: "read", ok: true }), cmd],
    [transfer[0], balance(1)[1]], [balance(1)[0], transfer[1]]]) {
    expect(get([wake, ...rows]).summary).toMatchObject({ confirmed: 0, multiple: 0 });
  }
  const missed = get([wake, cmd, row("bank", { action: "wage", to: "person" }), row("read"), row("phone")]);
  expect(missed.summary.recorded).toBe(0);
});

test("does not infer elapsed time, shared hands or a model round from a coarse or incomplete clock", () => {
  const rows = [...take("cup", 1), ...balance(2), ...later(transfer)];
  expect(get(rows, 15).summary).toMatchObject({ multiple: 1, unknown: 1, newRound: 0, adjacent: 0, resolutionSec: 15 });
  expect(auditBehavior(buildBehaviorTrace({ worldEvents: rows })).actions.handlingRounds.summary)
    .toMatchObject({ multiple: 1, unknown: 1, adjacent: 0, resolutionSec: null });
  expect(get([wake, ...take("A", 1), ...balance(2).map(e => ({ ...e, agent: "b" }))]).summary.multiple).toBe(0);
  expect(get([wake, ...take("A", 1), row("session"), ...take("B", 2)]).summary.multiple).toBe(0);
  expect(get([wake, ...take("A", 1), ...later(take("B", 2), 1), ...take("C", 3)]).summary)
    .toMatchObject({ multiple: 0, adjacent: 1 });
  expect(get([wake, ...take("A", 1), ...balance(2)].map(e => ({ ...e, tick: undefined }))).summary)
    .toMatchObject({ confirmed: 0, recorded: 2 });
});

test("counts an offer, a deposit and a pickup separately from a payment, with intervening actors", () => {
  const rows = [wake, row("hand", { item: "book", to: "b" }), ...take("book", 1).map(e => ({ ...e, agent: "b" })),
    row("verb", { verb: "hand", ok: true, round: 7 }), row("leave-item", { item: "book" }),
    row("verb", { verb: "hand", ok: true, round: 9 }), ...transfer];
  expect(get(rows).summary).toMatchObject({ recorded: 4, confirmed: 4, bins: 2, multiple: 1,
    extra: 2, newRound: 1, unknown: 1, sameRound: 0 });
  expect(get(rows).rows[0]?.steps.map(s => s.kind)).toEqual(["hand", "leave-item", "transfer"]);
});

test("reports an offer drawn back in the same second as another object action", () => {
  const back = row("withdraw-offer", { item: "phone", to: "b", reason: "pickup" });
  const [item, command] = take("drawing book", 16);
  // One command draws one object back and takes another. It stays one action, and the drawn back object is counted beside it.
  expect(get([wake, back, item, command]).summary).toMatchObject({ recorded: 1, confirmed: 1, extra: 0, withdrawn: 1, withdrawnBeside: 1 });
  const [check, used] = balance(17);
  expect(get([wake, check, back, used]).summary).toMatchObject({ confirmed: 1, extra: 0, withdrawnBeside: 1 });
  for (const rows of [[back, ...later([item, command])], [{ ...back, agent: "b" }, item, command], [back, item, { ...command, ok: false }], [back, row("session"), item, command]])
    expect(get([wake, ...rows]).summary).toMatchObject({ withdrawn: 1, withdrawnBeside: 0 });
});
