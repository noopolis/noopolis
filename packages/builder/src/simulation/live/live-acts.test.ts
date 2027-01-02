import { expect, test } from "vitest";
import { createActQueue, isBodyAct, stoppedRiders, travelReceipts } from "./live-acts.ts";

const frame = (stop?: string) => ({
  agents: [{ id: "dev", vehicleId: "bus-1", board: "s1" }, { id: "gus", vehicleId: "bus-1", board: "s2" }],
  vehicles: [{ id: "bus-1", ...(stop && { stop }) }],
});

test("a leave waits until the rider's vehicle stands at a stop other than its boarding stop", () => {
  expect([...stoppedRiders(frame())]).toEqual([]);
  expect([...stoppedRiders(frame("s1"))]).toEqual([["gus", "s1"]]);
  const queue = createActQueue();
  queue.add([{ actor: "dev", act_id: "leave-1", action: "leave" }, { actor: "gus", act_id: "go-1", to: "home" }]);
  expect(queue.drain(4, stoppedRiders(frame()))).toEqual([expect.objectContaining({ act_id: "go-1", action: "affordance:go" })]);
  expect(queue.drain(5, stoppedRiders(frame("s1")))).toEqual([]);
  expect(queue.drain(6, stoppedRiders(frame("s2")))).toEqual([{ at_tick: 6, act_id: "leave-1", action: "affordance:leave", input: {}, actor: "dev", principal_id: "agent:dev" }]);
  expect(queue.drain(7, stoppedRiders(frame("s2")))).toEqual([]);
});

test("a leave Simfile turns down at one stop waits for the next under a fresh act id", () => {
  const queue = createActQueue();
  queue.add([{ actor: "dev", act_id: "leave-1", action: "leave", to: "north-press" }]);
  expect(queue.drain(6, stoppedRiders(frame("s2")))).toEqual([expect.objectContaining({ act_id: "leave-1", input: { to: "north-press" } })]);
  queue.settle([{ act_id: "leave-1", accepted: false, code: "unknown_place" }]);
  // Asking again at the same stop would hold the doors, and the bus would never leave.
  for (const tick of [7, 8]) expect(queue.drain(tick, stoppedRiders(frame("s2")))).toEqual([]);
  expect(queue.drain(8, stoppedRiders(frame()))).toEqual([]);
  expect(queue.drain(9, stoppedRiders(frame("s3")))).toEqual([expect.objectContaining({ act_id: "leave-1-9" })]);
  queue.settle([{ act_id: "leave-1-9", accepted: true }]);
  expect(queue.drain(12, stoppedRiders(frame("s4")))).toEqual([]);
});

test("an engine that cannot walk people together gets a walk for each of them", () => {
  const queue = createActQueue(false);
  queue.add([{ actor: "dev", act_id: "go-1", to: "market", with: ["gus"] }]);
  expect(queue.drain(4, new Map())).toEqual([expect.objectContaining({ act_id: "go-1", input: { to: "market" } })]);
});

test("a go names who sets out together, and an empty list names nobody", () => {
  const go = { actor: "dev", act_id: "go-1", to: "market" };
  for (const list of [undefined, [], ["gus"], ["ada", "gus"]]) expect(isBodyAct({ ...go, with: list })).toBe(true);
  for (const list of ["gus", [""], ["gus", 3], null, {}]) expect(isBodyAct({ ...go, with: list })).toBe(false);
  const queue = createActQueue();
  queue.add([{ ...go, with: ["ada", "gus"] }, { ...go, act_id: "go-2", with: [] }]);
  expect(queue.drain(4, new Map())).toEqual([
    expect.objectContaining({ action: "affordance:go", input: { to: "market", with: ["ada", "gus"] } }),
    expect.objectContaining({ action: "affordance:go", input: { to: "market" } }),
  ]);
});

test("a mid-walk change of destination explicitly asks the engine to replan", () => {
  const change = { actor: "dev", act_id: "turn", to: "market", replan: true, with: ["gus"] } as const;
  expect(isBodyAct(change)).toBe(true);
  expect(isBodyAct({ ...change, replan: "true" })).toBe(false);
  const queue = createActQueue();
  queue.add([change]);
  expect(queue.drain(50, new Map())).toMatchObject([{ input: { to: "market", replan: true, with: ["gus"] } }]);
});

test("a rider can name the stop that leads to where they go", () => {
  const board = { actor: "dev", act_id: "ride", action: "board", line: "line-m5", stop: "north-r" } as const;
  expect(isBodyAct(board)).toBe(true);
  expect(isBodyAct({ ...board, stop: 3 })).toBe(false);
  const queue = createActQueue();
  queue.add([board]);
  expect(queue.drain(7, new Map())).toMatchObject([{ action: "affordance:board", input: { line: "line-m5", stop: "north-r" } }]);
});

test("forward only identified mind decisions and their public result, once", () => {
  const refused = { act_id: "mind-a-15", accepted: false, code: "already_travelling", reason: "private" };
  const ok = { act_id: "mind-b-17", accepted: true };
  const receipts = travelReceipts([refused, ok, null, { ...refused, act_id: "other" }, { ...refused, accepted: 0 },
    { ...refused, act_id: "mind-c", code: "sensitive" }]);
  expect(receipts).toEqual([{ actId: "mind-a-15", accepted: false, code: "already_travelling" },
    { actId: "mind-b-17", accepted: true }, { actId: "mind-c", accepted: false }]);
  expect(travelReceipts([refused, { ...refused, accepted: true }])).toEqual([]);
  expect(travelReceipts([ok, ok])).toEqual([{ actId: "mind-b-17", accepted: true }]);
});
