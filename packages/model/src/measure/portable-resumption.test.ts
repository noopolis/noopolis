import { expect, test } from "vitest";
import { auditBehavior, buildBehaviorTrace } from "./index.ts";

const one = { agent: "j", place: "flat", room: "open room", zone: "living room",
  action: "read", prop: "book", taskId: "a", toolId: "copy", durationSec: 180 };
const two = { ...one, zone: "kitchen", taskId: "b", durationSec: 37, timing: "remaining", resumedFrom: "a" };
const stock = { tick: 0, kind: "portable-stock", items: [{ id: "copy", owner: "j", item: "book" }] };
const other = { ...stock, items: [...stock.items, { id: "copy2", owner: "j", item: "book" }] };
function check(before: Record<string, unknown>, after: Record<string, unknown>, ...events: Record<string, unknown>[]) {
  const trace = buildBehaviorTrace({ simSecondsPerTick: 1, durationSec: 300, worldEvents: [
    ...events.filter(e => e.tick === 0),
    { ...before, kind: "used", tick: 51 },
    { ...before, kind: "task_end", tick: 194, status: "interrupted", reason: "moved or went to sleep" },
    ...events.filter(e => e.tick !== 0),
    { ...after, kind: "used", tick: 228 },
    { ...after, kind: "task_end", tick: 228 + Number(after.durationSec), status: "completed" },
  ] });
  return auditBehavior(trace).activity.errors.map(e => e.issue);
}

const problem = "resumption inconsistent with interrupted work";

test("finish reading or sketching in another part of the same open room with the same accessible copy", () => {
  expect(check(one, two, stock)).toEqual([]);
  for (const action of ["draw", "sketch"]) {
    const kit = { action, prop: "pencils" };
    expect(check({ ...one, ...kit }, { ...two, ...kit }, { ...stock, items: [{ id: "copy", owner: "j", item: "crayons" }] })).toEqual([]);
  }
  const placed = { ...stock, items: [{ id: "copy", place: "flat", spot: "desk", item: "book" }] };
  expect(check(one, two, placed)).toContain(problem);
  expect(check(one, two, placed, { tick: 204, kind: "take", agent: "j", place: "flat", spot: "desk", count: 1,
    item: "book", openingItem: "copy", itemId: "copy" })).toEqual([]);
});

test("a matching label, a different copy, a missing location or a fixed station cannot transfer progress", () => {
  expect(check(one, two)).toContain(problem);
  for (const fields of [{ durationSec: 38 }, { agent: "k" }, { room: "kitchen" }, { zone: "" }, { zone: "street" },
    { toolId: "copy2" }, { place: "next door" }]) expect(check(one, { ...two, ...fields }, other)).toContain(problem);
  expect(check(one, two, { ...stock, items: [{ id: "copy", owner: "j", item: "pencils" }] })).toContain(problem);
  for (const fields of [{ toolId: undefined }, { prop: "sofa" }, { room: "living room" }])
    expect(check({ ...one, ...fields }, { ...two, ...fields }, stock)).toContain(problem);
  expect(check(one, two, stock, { kind: "leave-item", tick: 208, agent: "j", place: "flat", spot: "desk",
    itemId: "copy", item: "book", count: 1, transferId: "drop" })).toContain(problem);
});
