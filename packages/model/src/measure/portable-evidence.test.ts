import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace } from "./index.ts";
import { observerTimeline } from "./observer-timeline.ts";
import { TRACE_METRICS } from "./behavior-invariants.ts";

const at = (tick: number, kind: string, fields: Record<string, unknown> = {}) =>
  ({ tick, kind, agent: "a", place: "flat", room: "kitchen", ...fields });
const id = "placed/flat/0", item = "colored pencils";
const opening = at(0, "portable-stock", { items: [{ id, item, spot: "fridge", place: "flat" }] });
const take = at(1, "take", { spot: "fridge", count: 1, openingItem: id, itemId: id, item });
const hand = at(2, "hand", { to: "b", count: 1, itemId: id, item, transferId: "x" });
const receive = at(3, "take", { agent: "b", from: "a", count: 1, itemId: id, item, transferId: "x" });
const draw = at(4, "used", { thing: "pencils", action: "draw", toolId: id, taskId: "d", durationSec: 5 });
const trace = (...worldEvents: Record<string, unknown>[]) => buildBehaviorTrace({ worldEvents, simSecondsPerTick: 1, durationSec: 10 });
const problem = (...events: Record<string, unknown>[]) => auditBehavior(trace(opening, ...events)).transfers.portable.errors;

it("keeps ownership with the giver until acceptance and detects use by the wrong person", () => {
  expect(problem(take, hand, draw)).toEqual([]);
  expect(problem(take, hand, receive, { ...draw, agent: "b" })).toEqual([]);
  expect(problem(take, hand, receive, draw)[0]?.summary).toMatch(/out of reach/);
  expect(TRACE_METRICS["transfer-integrity"](trace(opening, take, hand, receive, draw))).toMatchObject({ ok: false, violations: 1 });
  expect(problem(take, hand, { ...receive, itemId: "placed/flat/9" })[0]?.summary).toMatch(/identity/);
  expect(problem(take, hand, receive, { ...draw, toolId: undefined })[0]?.summary).toMatch(/missing/);
  expect(problem(take, hand, receive, { ...hand, tick: 4 })[0]?.summary).toMatch(/non-holder/);
});

it("requires an identified object at the right location even for the initial pickup", () => {
  expect(problem(take)).toEqual([]);
  expect(problem({ ...take, spot: "desk" })).toHaveLength(1);
  expect(problem({ ...take, count: 2 })).toHaveLength(1);
  expect(problem({ ...take, item: "some other item" })).toHaveLength(1);
  expect(problem(take, { ...take, tick: 2 })).toHaveLength(1);
  expect(problem(opening)).toHaveLength(1);
  expect(problem(draw)).toHaveLength(1);
  const drop = at(3, "leave-item", { item, itemId: id, count: 1, spot: "table", transferId: "y" });
  expect(problem(take, drop, { ...draw, agent: "b" })).toEqual([]);
  expect(problem(take, drop, { ...draw, agent: "b", room: "living room" })).toHaveLength(1);
  expect(auditBehavior(trace(take, draw)).transfers.portable.errors[0]?.summary).toMatch(/without opening stock/);
  expect(auditBehavior(trace({ ...opening, items: null })).transfers.portable.errors[0]?.summary).toMatch(/invalid/);
  expect(auditBehavior(trace({ ...take, itemId: undefined }, { ...draw, toolId: undefined })).transfers.portable)
    .toMatchObject({ recorded: false, checked: 0, errors: [] });
});

it("accepts an interruption when the shared set is removed, rejects a false completion", () => {
  const desk = at(0, "portable-stock", { items: [{ id, item, spot: "table", place: "flat" }] });
  const grab = { ...take, spot: "table", agent: "b", tick: 6 };
  const result = (status: string) => auditBehavior(trace(desk, draw, grab, at(9, "task_end",
    { taskId: "d", action: "draw", prop: "pencils", status, toolId: id }))).transfers.portable;
  expect(result("interrupted").errors).toEqual([]);
  expect(result("completed").errors[0]?.summary).toMatch(/out of reach/);
  const putBack = at(7, "leave-item", { agent: "b", item, itemId: id, count: 1, spot: "table", transferId: "y" });
  const end = at(9, "task_end", { taskId: "d", action: "draw", prop: "pencils", status: "completed", toolId: id });
  expect(auditBehavior(trace(desk, draw, grab, putBack, end)).transfers.portable.errors[0]?.summary).toMatch(/out of reach/);
});

it("links pickup, offer, receipt and work in the review timeline", () => {
  const timeline = observerTimeline(trace(opening, take, hand, receive, { ...draw, agent: "b" }));
  expect(timeline.pairs.map(r => r.label).filter(label => label.startsWith("colored pencils"))).toEqual([
    "colored pencils · a take → a hand · 1s",
    "colored pencils · a hand → b take · 1s",
    "colored pencils · b take → b start · 1s",
  ]);
});

it("compares the chosen surface with identical stock at the actor's recorded position", () => {
  const item = "cotton mask", a = "placed/flat/0", b = "placed/flat/1";
  const stock = at(0, "portable-stock", { items: [
    { id: a, item, place: "flat", spot: "sewing table" }, { id: b, item, owner: "b" },
  ] });
  const deposit = at(1, "leave-item", { agent: "b", item, itemId: b, count: 1, spot: "doorway", transferId: "gift" });
  const act = at(2, "verb", { agent: "a", spot: "doorway", verb: "take", ok: true, params: { item } });
  const far = at(2, "take", { agent: "a", spot: "sewing table", openingItem: a, itemId: a, count: 1, item });
  const near = at(2, "take", { agent: "a", spot: "doorway", itemId: b, count: 1, transferId: "gift", item });
  const inspect = (...events: Record<string, unknown>[]) => auditBehavior(trace(stock, ...events)).transfers.portable;
  expect(inspect(deposit, far, act)).toMatchObject({ errors: [], choices: [
    { earlier: 1, t: 2, selected: "sewing table", local: false, alternatives: ["doorway"] },
  ] });
  expect(inspect(deposit, near, act).choices).toMatchObject([{ local: true, selected: "doorway", alternatives: ["sewing table"] }]);
  expect(inspect(deposit, far).choices).toEqual([]);
  expect(inspect(far, act).choices).toEqual([]);
  expect(inspect(deposit, far, { ...act, spot: "" }).choices).toEqual([]);
  expect(inspect(deposit, far, { ...act, spot: "kitchen" }).choices).toEqual([]);
  expect(inspect(deposit, near, act, { ...far, tick: 3 }, { ...act, tick: 3 }).choices).toHaveLength(1);
  expect(observerTimeline(trace(stock, deposit, far, act)).pairs.some(p => p.label.includes("took cotton mask from sewing table"))).toBe(true);
});

it("a desk is not evidence of a device, and old recordings without device identities stay unverified", () => {
  const work = { ...draw, thing: "desk", room: "living room", action: "use laptop", toolId: undefined };
  const stock = { ...opening, laptops: true, items: [{ id, item: "laptop", owner: "b" }] };
  const check = (...rows: Record<string, unknown>[]) => auditBehavior(trace(...rows)).transfers.portable;
  expect(check(opening, work)).toMatchObject({ errors: [], devices: [{ recorded: false }] });
  for (const items of [[], stock.items]) {
    expect(check({ ...stock, items }, work).errors[0]?.summary).toContain("missing or different tool");
  }
  const assigned = { ...work, toolId: id };
  expect(check(stock, assigned).errors[0]?.summary).toContain("out of reach");
  expect(check({ ...stock, items: [{ id, owner: "a", item: "laptop bag" }] }, assigned).errors[0]?.summary)
    .toContain("missing or different tool");
  expect(check(stock, { ...assigned, agent: "b" })).toMatchObject({ errors: [], devices: [{ recorded: true, toolId: id }] });
  expect(TRACE_METRICS["transfer-integrity"](trace(stock, assigned))).toMatchObject({ ok: false, violations: 1 });
});

it("one laptop cannot do simultaneous work or disappear and return inside one uninterrupted session", () => {
  const stock = { ...opening, laptops: true, items: [{ id, item: "laptop", place: "flat", spot: "desk" }] };
  const start = { ...draw, tick: 1, thing: "desk", room: "living room", action: "use laptop" };
  const use = (agent: string, tick: number) => ({ ...start, agent, tick, taskId: agent });
  const done = { ...start, kind: "task_end", tick: 6, prop: "desk", status: "completed", taskId: "a" };
  const check = (...rows: Record<string, unknown>[]) => auditBehavior(trace(stock, use("a", 1), ...rows)).transfers.portable;
  expect(check(use("b", 2)).errors[0]?.summary).toContain("already in use");
  expect(check(done, use("b", 6)).errors).toEqual([]);
  expect(check({ ...done, toolId: "other" }).errors[0]?.summary).toContain("different tool");
  const pickup = { ...take, tick: 2, item: "laptop", agent: "b", room: "living room", spot: "desk" };
  const putBack = { ...pickup, tick: 3, kind: "leave-item", openingItem: undefined, transferId: "return" };
  expect(check(pickup).errors[0]?.summary).toContain("moved during");
  expect(check({ ...pickup, itemId: "", openingItem: "" }).errors[0]?.summary).toContain("tool identity");
  expect(check(pickup, putBack, done).errors.map(e => e.summary)).toContain("laptop out of reach for a");
});

it("does not revive an old offer after the giver finishes using that laptop", () => {
  const stock = { ...opening, laptops: true, items: [{ id, item: "laptop", owner: "a" }, { id: "another", item: "laptop", owner: "a" }] };
  const start = { ...draw, tick: 3, thing: "desk", room: "living room", action: "use laptop", durationSec: 2 };
  const done = { ...start, kind: "task_end", tick: 5, prop: "desk", status: "completed" };
  const give = { ...hand, item: "laptop" };
  const accept = { ...receive, tick: 7, item: "laptop" };
  const test = (toolId: string) => auditBehavior(trace(stock, give, { ...start, toolId }, { ...done, toolId }, accept)).transfers;
  expect(test(id).inconsistent).toHaveLength(1);
  expect(test("another").inconsistent).toEqual([]);
  expect(auditBehavior(trace(stock, start, done, { ...give, tick: 6 }, accept)).transfers.inconsistent).toEqual([]);
});

it("links sofa reading to a reachable copy and distinguishes an old unobserved book from an impossible one", () => {
  const start = { ...draw, action: "read", thing: "sofa", room: "living room" };
  const stop = { ...start, kind: "task_end", tick: 9, prop: "sofa", status: "completed" };
  const stock = { ...opening, sofaBooks: true, items: [{ id, item: "novel", owner: "a" }] };
  const missing = { ...start, toolId: undefined };
  const check = (...rows: Record<string, unknown>[]) => auditBehavior(trace(...rows)).transfers.portable;
  expect(check(opening, missing)).toMatchObject({ errors: [], books: [{ recorded: false }] });
  expect(check(stock, start, stop)).toMatchObject({ errors: [], books: [{ recorded: true, toolId: id }] });
  expect(check(stock, missing).errors[0]?.summary).toContain("missing");
  expect(check(stock, start, { ...stop, toolId: undefined }).errors[0]?.summary).toContain("different tool");
  expect(check(stock, { ...start, agent: "b" }).errors[0]?.summary).toContain("out of reach");
  expect(check(opening, start).errors[0]?.summary).toContain("different tool");
  expect(TRACE_METRICS["transfer-integrity"](trace(stock, missing))).toMatchObject({ ok: false, violations: 1 });
});

it("follows the paper under a drawing and accepts older logs that did not name it", () => {
  const pad = { id: "pad", item: "sketchbook", owner: "b" }, set = { id, item, owner: "a" };
  const stock = (...items: object[]) => at(0, "portable-stock", { items });
  const errors = (...events: Record<string, unknown>[]) => auditBehavior(trace(...events)).transfers.portable.errors;
  const named = { ...draw, materialId: "pad" };
  expect(errors(stock(set, { ...pad, owner: "a" }), named)).toEqual([]);
  expect(errors(stock(set), draw)).toEqual([]);
  expect(errors(stock(set, pad), named)[0]?.summary).toMatch(/material out of reach/);
  expect(errors(stock(set, { ...pad, owner: "a" }), draw)[0]?.summary).toMatch(/missing or different material/);
});
