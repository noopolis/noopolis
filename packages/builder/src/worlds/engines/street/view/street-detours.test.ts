import assert from "node:assert/strict";
import { test } from "vitest";
import type { RoadChange } from "@noopolis/model";
import { engineModule, sessionInput } from "../../../../simulation/live/index.ts";
import type { FrameAgent, FrameVehicle, LiveFrame, SessionInput } from "../../../../simulation/live/index.ts";
import { projectFiles } from "../../../../simulation/export/index.ts";
import { canalMetropolis } from "../../../../simulation/catalog/index.ts";
import { verifyClearance } from "../../../../../scripts/verify-clearance.mjs";

// A session as these tests drive it: its sample is the clearance check's own shape.
interface Session { scheduleNavigation(changes: RoadChange[]): void; step(): { frame: LiveFrame; sample: Parameters<typeof verifyClearance>[0] } }
interface Engine { createSession(input: SessionInput): Session }
const { createSession } = (await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"))) as Engine;

// A bus as the frame lists it: the layover and lap fields ride on the vehicle.
interface Bus extends FrameVehicle { layoverUntil?: number }

function at<T>(items: readonly (T | undefined)[], index: number): T {
  const item = items.at(index);
  assert.ok(item !== undefined, "nothing at " + index);
  return item;
}
function found<T>(item: T | undefined): T {
  assert.ok(item !== undefined, "not found");
  return item;
}
const pose = (body: FrameVehicle): number[] => found(body.at);

function observe(input: SessionInput, change: RoadChange | null, ticks: number): LiveFrame[] {
  const run = createSession(input), frames: LiveFrame[] = [];
  for (let tick = 0; tick < ticks; tick++) {
    if (tick === change?.tick) run.scheduleNavigation([change]);
    const { frame, sample } = run.step();
    verifyClearance(sample, input.bodySizes as Parameters<typeof verifyClearance>[1]);
    frames.push(frame);
  }
  return frames;
}

test("an active Canal driver reaches the same bay by a different avenue after a live closure", () => {
  const project = canalMetropolis();
  delete project.liveSession?.publicTransport; // Original exported bay assignments.
  const input = sessionInput(projectFiles(project));
  const open = observe(input, null, 32);
  const echo = (frames: LiveFrame[]): FrameVehicle[] => frames.map(frame => found(frame.vehicles?.find(car => car.id === "car:echo-050")));
  const departure = echo(open).findIndex(car => car.from === "home-chalk");
  assert.ok(departure > 0, "the owner must reach the car before it can drive");
  const interrupted = observe(input, { tick: departure, section: "avenue/4/2", closed: true }, open.length);
  const direct = echo(open), detour = echo(interrupted);
  assert.deepEqual(direct.slice(0, departure), detour.slice(0, departure));
  const driver = (frame: LiveFrame): FrameAgent => found(frame.agents.find(agent => agent.id === "echo-050"));
  assert.equal(at(direct, 2).place, "home-chalk");
  assert.equal(driver(at(open, 2)).from, "home-chalk");
  assert.equal(driver(at(open, 2)).footStage, "access");
  assert.ok(detour.some(car => car.navigation === "detour"));
  assert.ok(detour.some((car, tick) =>
    Math.hypot(at(pose(at(direct, tick)), 0) - at(pose(car), 0), at(pose(at(direct, tick)), 2) - at(pose(car), 2)) > 10));
  const arrival = (frames: LiveFrame[]): number => frames.findIndex(frame => driver(frame).place === "switchyard-works");
  assert.ok(arrival(open) > departure && arrival(interrupted) > departure);
  const parked = detour.findIndex(car => car.place === "switchyard-works");
  assert.equal(driver(at(interrupted, parked)).footStage, "egress");
  assert.deepEqual(at(direct, -1).at, at(detour, -1).at);
  assert.equal(at(direct, -1).parking, at(detour, -1).parking);
  assert.equal(at(interrupted, 0).agents.length, 200);
});

test("the scheduled buses detour and keep visiting their original signed stops", () => {
  const input = sessionInput(projectFiles(canalMetropolis(12)));
  const open = observe(input, null, 22);
  // The first bus leaves the terminal at tick 3; its driveway exit closes just before.
  const closed = observe(input, { tick: 2, section: "terminal/1", closed: true }, 22);
  const id = "bus/canal-metropolis/1", bus = (frame: LiveFrame): Bus => found(frame.vehicles?.find(b => b.id === id));
  assert.equal(bus(at(closed, 2)).layoverUntil, 3);
  assert.equal(bus(at(closed, 3)).navigation, "detour");
  assert.ok((found(at(closed, -1).vehicles?.find(body => body.mode === "train")).lap ?? 0) >= 1);
  const consecutiveStops = (frames: LiveFrame[]): string[] => frames.map(bus).map(b => b.stop).filter((stop): stop is string => !!stop)
    .filter((stop, i, all) => !i || stop !== all[i - 1]);
  const expected = consecutiveStops(open), observed = consecutiveStops(closed);
  assert.ok(observed.length >= 4);
  assert.deepEqual(observed, expected.slice(0, observed.length));
  assert.ok(closed.some(frame => (bus(frame).passengers?.length ?? 0) > 0));
});
