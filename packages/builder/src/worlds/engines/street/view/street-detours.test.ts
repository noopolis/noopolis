import assert from "node:assert/strict";
import { test } from "vitest";
import { parseWorldSource, type RoadChange } from "@noopolis/model";
import { engineModule, sessionInput } from "../../../../simulation/live/index.ts";
import type { FrameAgent, FrameVehicle, LiveFrame, SessionInput } from "../../../../simulation/live/index.ts";
import { projectFiles } from "../../../../simulation/export/index.ts";
import { gridSociety } from "../../../../simulation/catalog/index.ts";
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

test("an active grid driver reaches the same bay by a different avenue after a live closure", () => {
  const project = gridSociety(20, { layout: "metropolis" });
  delete project.liveSession?.publicTransport; // Original exported bay assignments.
  for (const id of ["nora-lin", "samir-patel", "clara-silva", "david-okafor"]) {
    const p = found(project.people.find(person => person.id === id));
    p.teamIds = [p.teamIds[0]!, "south-library"];
    p.trips = [{ id: "cross-town", from: p.teamIds[0]!, to: "south-library", departure: "08:00", minutes: 15, mode: "Car", channels: [] }];
  }
  const driverPerson = found(project.people.find(p => p.id === "clara-silva"));
  const home = found(driverPerson.teamIds[0]);
  project.liveSession = { ...project.liveSession, startMinute: 479.75 };
  const input = sessionInput(projectFiles(project));
  const world = parseWorldSource(input.world, input.worldFiles) as unknown as {
    navigation: { links: [number, number, string | undefined][] };
    routes: Record<string, { clearance?: Record<string, { via?: [number, number][] }> }>;
  };
  const edgeMap = new Map(world.navigation.links.map(([a, b, s]) => [`${a}/${b}`, s]));
  const via = found(Object.values(world.routes).map(r => r.clearance?.[driverPerson.id]?.via).find(v => (v?.length ?? 0) > 2));
  const roadSections = [...new Set(via.slice(1).map(([, b], i) => edgeMap.get(`${via[i]![1]}/${b}`)).filter((s): s is string => !!s && !s.startsWith("walk/")))];
  const open = observe(input, null, 48);
  const carId = "car:" + driverPerson.id;
  const track = (frames: LiveFrame[]): FrameVehicle[] => frames.map(frame => found(frame.vehicles?.find(car => car.id === carId)));
  const departure = track(open).findIndex(car => car.from === home);
  assert.ok(departure > 0, "the owner must reach the car before it can drive");
  const driver = (frame: LiveFrame): FrameAgent => found(frame.agents.find(agent => agent.id === driverPerson.id));
  let interrupted: LiveFrame[] | undefined;
  let detour: FrameVehicle[] | undefined;
  for (const section of roadSections) {
    const trial = observe(input, { tick: departure, section, closed: true }, open.length);
    const cars = track(trial);
    if (cars.some(car => car.navigation === "detour") && cars.at(-1)?.place === "south-library") {
      interrupted = trial;
      detour = cars;
      break;
    }
  }
  assert.ok(interrupted && detour, "closing a route avenue triggers a live detour to the same bay");
  const direct = track(open);
  assert.deepEqual(direct.slice(0, departure), detour.slice(0, departure));
  assert.equal(at(direct, departure - 1).place, home);
  assert.equal(driver(at(open, departure - 1)).from, home);
  assert.equal(driver(at(open, departure - 1)).footStage, "access");
  assert.ok(detour.some(car => car.navigation === "detour"));
  assert.ok(detour.some((car, tick) =>
    Math.hypot(at(pose(at(direct, tick)), 0) - at(pose(car), 0), at(pose(at(direct, tick)), 2) - at(pose(car), 2)) > 6));
  const arrival = (frames: LiveFrame[]): number => frames.findIndex(frame => driver(frame).place === "south-library");
  assert.ok(arrival(open) > departure && arrival(interrupted) > departure);
  const parked = detour.findIndex(car => car.place === "south-library");
  assert.equal(driver(at(interrupted, parked)).footStage, "egress");
  assert.deepEqual(at(direct, -1).at, at(detour, -1).at);
  assert.equal(at(direct, -1).parking, at(detour, -1).parking);
  assert.equal(at(interrupted, 0).agents.length, project.people.length);
});

test("the scheduled buses detour and keep visiting their original signed stops", () => {
  const project = gridSociety(12, { layout: "metropolis" });
  for (const person of project.people) if (person.trips?.[0]) {
    person.trips[0].mode = "Bus";
    person.trips[0].departure = "08:00";
  }
  project.liveSession = { ...project.liveSession, startMinute: 479.75 };
  const input = sessionInput(projectFiles(project));
  const open = observe(input, null, 40);
  const id = found(at(open, 0).vehicles?.find(v => v.mode === "bus")).id;
  const bus = (frame: LiveFrame): Bus => found(frame.vehicles?.find(b => b.id === id));
  const firstLeave = found(bus(at(open, 0)).layoverUntil);
  // Close the terminal driveway exit right before the first bus leaves.
  const closed = observe(input, { tick: Math.max(0, firstLeave - 1), section: "terminal/1", closed: true }, 40);
  assert.equal(bus(at(closed, Math.max(0, firstLeave - 1))).layoverUntil, firstLeave);
  assert.equal(bus(at(closed, firstLeave)).navigation, "detour");
  assert.ok((found(at(closed, -1).vehicles?.find(body => body.mode === "train")).lap ?? 0) >= 1);
  const consecutiveStops = (frames: LiveFrame[]): string[] => frames.map(bus).map(b => b.stop).filter((stop): stop is string => !!stop)
    .filter((stop, i, all) => !i || stop !== all[i - 1]);
  const expected = consecutiveStops(open), observed = consecutiveStops(closed);
  assert.ok(observed.length >= 4);
  assert.deepEqual(observed, expected.slice(0, observed.length));
  assert.ok(closed.some(frame => (bus(frame).passengers?.length ?? 0) > 0));
});
