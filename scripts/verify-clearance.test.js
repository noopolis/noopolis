import test from "node:test";
import assert from "node:assert/strict";
import { verifyClearance } from "./verify-clearance.mjs";

test("the portable verifier catches a crossing between clear observations and a doubled parking bay", () => {
  const sizes = { east: [2, 1, 1], north: [2, 1, 1] };
  const east = { id: "east", at: [4, 0, 0, 0], trail: [[-4, 0, 0, 0], [4, 0, 0, 0]] };
  const north = { id: "north", at: [0, 0, 4, Math.PI / 2], trail: [[0, 0, -4, Math.PI / 2], [0, 0, 4, Math.PI / 2]] };
  const frame = (a, b) => ({ tick: 3, bodies: [a, b] });
  assert.throws(() => verifyClearance(frame(east, north), sizes), /north overlaps east at tick 3, sample 1/);
  assert.throws(() => verifyClearance(frame({ id: "east", at: east.at }, { id: "north", at: east.at }), sizes), /overlaps/);
  const bridge = { ...north, at: [0, 2, 4, Math.PI / 2], trail: north.trail.map(([x, , z, yaw]) => [x, 2, z, yaw]) };
  assert.doesNotThrow(() => verifyClearance(frame(east, bridge), sizes));
});

test("the download verifies the passenger list while an empty bus keeps its identity", () => {
  const sizes = { bus: [4, 1, 2] };
  const vehicle = { id: "bus", at: [1, 0, 2, 0], service: "loop", passengers: [] };
  const rider = { agent: "Ada", service: "loop", stage: "riding", body: "bus" };
  const sample = (passengers, transit) => ({ tick: 2, bodies: [{ ...vehicle, passengers }], transit });
  assert.doesNotThrow(() => verifyClearance(sample([], [{ ...rider, stage: "waiting", body: undefined }]), sizes));
  assert.doesNotThrow(() => verifyClearance(sample(["Ada"], [rider]), sizes));
  assert.throws(() => verifyClearance(sample(["Ada", "Ada"], [rider]), sizes), /inconsistent seat/);
  assert.throws(() => verifyClearance(sample([], [rider]), sizes), /missing from the vehicle/);
});
