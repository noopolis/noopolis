import { expect, test } from "vitest";
import { createActQueue, stoppedRiders } from "./live-acts.ts";

const frame = (stop?: string) => ({
  agents: [{ id: "dev", vehicleId: "bus-1", board: "s1" }, { id: "gus", vehicleId: "bus-1", board: "s2" }],
  vehicles: [{ id: "bus-1", ...(stop && { stop }) }],
});

test("a leave waits until the rider's vehicle stands at a stop other than its boarding stop", () => {
  expect([...stoppedRiders(frame())]).toEqual([]);
  expect([...stoppedRiders(frame("s1"))]).toEqual(["gus"]);
  const queue = createActQueue();
  queue.add([{ actor: "dev", act_id: "leave-1", action: "leave" }, { actor: "gus", act_id: "go-1", to: "home" }]);
  expect(queue.drain(4, stoppedRiders(frame()))).toEqual([expect.objectContaining({ act_id: "go-1", action: "affordance:go" })]);
  expect(queue.drain(5, stoppedRiders(frame("s1")))).toEqual([]);
  expect(queue.drain(6, stoppedRiders(frame("s2")))).toEqual([{ at_tick: 6, act_id: "leave-1", action: "affordance:leave", input: {}, actor: "dev", principal_id: "agent:dev" }]);
  expect(queue.drain(7, stoppedRiders(frame("s2")))).toEqual([]);
});
