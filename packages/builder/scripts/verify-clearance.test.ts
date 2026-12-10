import { test } from "vitest";
import assert from "node:assert/strict";
import { pedestrianVerifier, terminalVerifier, verifyClearance } from "./verify-clearance.mjs";

type Pose = [number, number, number, number];
type Size = [number, number, number];
type Sample = Parameters<typeof verifyClearance>[0];
type Rider = NonNullable<Sample["transit"]>[number];

test("portable pedestrian checks keep a waiting or arrived agent in occupied space until departure", () => {
  const at: Pose = [1, 0, 2, 0], verify = pedestrianVerifier({ minimum: .65, starts: { a: at } });
  const sample = (y: number, stage: string): Sample => ({ tick: 7, transit: [{ agent: "b", at: [1.1, y, 2, 0], stage }] });
  assert.throws(() => verify(sample(0, "waiting"), []), /b overlaps a on foot at tick 7/);
  verify(sample(3, "waiting"), []);
  verify(sample(0, "riding"), []);
  verify(sample(0, "access"), [{ kind: "presence.left", actor: "a" }]);
  assert.throws(() => verify(sample(0, "waiting"), [{ kind: "presence.arrived", actor: "a", payload: { at } }]), /overlaps a/);
});

test("an arrival keeps standing only at its own declared spot, and goes in at a place's shared door", () => {
  const home: Pose = [1, 0, 2, 0], desk: Pose = [5, 0, 2, 0], door: Pose = [9, 0, 2, 0];
  const verify = pedestrianVerifier({ minimum: .65, starts: { a: home }, spots: { a: [desk] } });
  const next = (at: Pose, tick: number): Sample => ({ tick, transit: [{ agent: "b", at: [at[0] + .1, 0, at[2], 0], stage: "waiting" }] });
  verify({ tick: 1, transit: [] }, [{ kind: "presence.left", actor: "a" }, { kind: "presence.arrived", actor: "a", payload: { at: door } }]);
  verify(next(door, 2), []);
  verify({ tick: 3, transit: [] }, [{ kind: "presence.left", actor: "a" }, { kind: "presence.arrived", actor: "a", payload: { at: desk } }]);
  assert.throws(() => verify(next(desk, 4), []), /b overlaps a on foot at tick 4/);
});

test("a passenger stepping out of a car cannot cross another pedestrian between ticks", () => {
  const walk = (a: Pose, b: Pose, from: number, to: number) => ({ stage: "egress", from, to, at: b, trail: [a, b], trailTimes: [0, 1] });
  const west: Pose = [-1, .3, 0, 0], east: Pose = [1, .3, 0, 0], north: Pose = [0, .3, -1, 0], south: Pose = [0, .3, 1, 0];
  function cross(from: number, to: number, height = .3) {
    const leg = walk([north[0], height, north[2], 0], [south[0], height, south[2], 0], from, to);
    const verify = pedestrianVerifier({ minimum: .5 });
    verify({ tick: 9, transit: [] }, [
      { kind: "presence.arrived", actor: "walker", payload: { at: east, trail: [west, east], trailTimes: [.25, .5] } },
      { kind: "presence.arrived", actor: "driver", payload: { at: leg.at, footSegments: [leg] } },
    ]);
  }
  assert.throws(() => cross(.25, .5), /on foot at tick 9/);
  assert.doesNotThrow(() => cross(.50, .75));
  assert.doesNotThrow(() => cross(.25, .5, 3));
});

test("the portable verifier catches a crossing between clear observations and a doubled parking bay", () => {
  const sizes: Record<string, Size> = { east: [2, 1, 1], north: [2, 1, 1] };
  const east = { id: "east", at: [4, 0, 0, 0] as Pose, trail: [[-4, 0, 0, 0], [4, 0, 0, 0]] as Pose[] };
  const north = { id: "north", at: [0, 0, 4, Math.PI / 2] as Pose, trail: [[0, 0, -4, Math.PI / 2], [0, 0, 4, Math.PI / 2]] as Pose[] };
  type Body = NonNullable<Sample["bodies"]>[number];
  const frame = (a: Body, b: Body): Sample => ({ tick: 3, bodies: [a, b] });
  assert.throws(() => verifyClearance(frame(east, north), sizes), /north overlaps east at tick 3, sample 1/);
  assert.throws(() => verifyClearance(frame({ id: "east", at: east.at }, { id: "north", at: east.at }), sizes), /overlaps/);
  const bridge = { ...north, at: [0, 2, 4, Math.PI / 2] as Pose, trail: north.trail.map(([x, , z, yaw]): Pose => [x, 2, z, yaw]) };
  assert.doesNotThrow(() => verifyClearance(frame(east, bridge), sizes));
});

test("the download verifies the passenger list while an empty bus keeps its identity", () => {
  const sizes: Record<string, Size> = { bus: [4, 1, 2] };
  const vehicle = { id: "bus", at: [1, 0, 2, 0] as Pose, service: "loop", passengers: [] as string[] };
  const rider: Rider = { agent: "Ada", service: "loop", stage: "riding", body: "bus" };
  const sample = (passengers: string[], transit: Rider[]): Sample => ({ tick: 2, bodies: [{ ...vehicle, passengers }], transit });
  assert.doesNotThrow(() => verifyClearance(sample([], [{ ...rider, stage: "waiting", body: undefined }]), sizes));
  assert.doesNotThrow(() => verifyClearance(sample(["Ada"], [rider]), sizes));
  assert.throws(() => verifyClearance(sample(["Ada", "Ada"], [rider]), sizes), /inconsistent seat/);
  assert.throws(() => verifyClearance(sample([], [rider]), sizes), /missing from the vehicle/);
});

test("portable terminal checks reject early departures, moving stations and partial first laps", () => {
  const service = { ring: { stop: "depot", dwell: 2 } };
  const frame = (tick: number, stop?: string, lap = 0, until?: number, x = 4): Sample => ({ tick, bodies: [{ id: "shuttle", service: "ring", stop,
    lap, layoverUntil: until, at: [x, 0, 0, 0] }] });
  const arrival = [frame(0, "market"), frame(1), frame(2, "depot", 0, 4)];
  const day = [...arrival, frame(3, "depot", 0, 4), frame(4), frame(5, "market"), frame(6, "depot", 1, 8)];
  day.forEach(terminalVerifier(service));
  for (const wrong of [frame(3), frame(3, "depot", 0, 4, 5), frame(3, "depot", 0, 5)])
    assert.throws(() => [...arrival, wrong].forEach(terminalVerifier(service)), /shuttle at tick 3/);
  assert.throws(() => [frame(0, "market"), frame(1, "depot", 1, 3)].forEach(terminalVerifier(service)), /shuttle at tick 1/);
});
