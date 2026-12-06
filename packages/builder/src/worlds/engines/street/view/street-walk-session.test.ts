import assert from "node:assert/strict";
import { test } from "vitest";
import { parse } from "yaml";
import { canalMetropolis } from "../../../../simulation/catalog/index.ts";
import { engineModule, sessionInput } from "../../../../simulation/live/index.ts";
import type { FrameAgent, FrameVehicle, LiveFrame, LiveSession, SessionInput } from "../../../../simulation/live/index.ts";
import { projectFiles } from "../../../../simulation/export/index.ts";

interface Engine { createSession(input: SessionInput): LiveSession }
const { createSession } = (await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"))) as Engine;

// The parts of the world file these tests read: its walking links and each route's walk.
interface WorldFile {
  navigation: { links: [string, string, string | undefined][] };
  routes: Record<string, { from: string; to: string; walk: { via: [string, string][] } }>;
}
function at<T>(items: readonly (T | undefined)[], index: number): T {
  const item = items.at(index);
  assert.ok(item !== undefined, "nothing at " + index);
  return item;
}

function homeEntrance(input: SessionInput): string {
  const { navigation, routes }: WorldFile = parse(input.world);
  const schoolRun = Object.values(routes).find(r => r.from === "home-alder" && r.to === "lockside-school");
  assert.ok(schoolRun, "the school run exists");
  const { via } = schoolRun.walk;
  const sections = new Map(navigation.links.map(([a, b, section]) => [a + "/" + b, section]));
  const door = via.slice(1).map(([, b], i) => sections.get(at(via, i)[1] + "/" + b)).find(s => s?.startsWith("walk/entrance/"));
  assert.ok(door, "the school run passes through the street entrance of the family home");
  return door;
}

function morning(input: SessionInput, section: string | null, reopen: number | null, ticks: number): LiveFrame[] {
  const run = createSession(input), frames: LiveFrame[] = [];
  if (section) run.scheduleNavigation([{ tick: 0, section, closed: true }]);
  for (let tick = 0; tick < ticks; tick++) {
    if (section && tick === reopen) run.scheduleNavigation([{ tick, section, closed: false }]);
    frames.push(run.step().frame);
  }
  return frames;
}

const agentOf = (frame: LiveFrame, id: string): FrameAgent => {
  const agent = frame.agents.find(a => a.id === id);
  assert.ok(agent, "no agent " + id);
  return agent;
};
const carOf = (frame: LiveFrame, id: string): FrameVehicle => {
  const car = frame.vehicles?.find(v => v.id === id);
  assert.ok(car, "no vehicle " + id);
  return car;
};
const pose = (body: { at?: number[] | undefined }): number[] => {
  assert.ok(body.at, "the body has no pose");
  return body.at;
};

test("a school run can detour around a blocked sidewalk and waits for its only closed door", () => {
  const input = sessionInput(projectFiles(canalMetropolis(1)));
  const open = morning(input, null, null, 32);
  const detour = morning(input, "walk/sidewalk/-afu.0/-afu.8wa", null, 32);
  const stopped = morning(input, homeEntrance(input), 6, 32);
  for (const id of ["relay-001", "echo-002"]) {
    const direct = open.map(frame => agentOf(frame, id)), alternate = detour.map(frame => agentOf(frame, id)), waiting = stopped.map(frame => agentOf(frame, id));
    const firstArrival = (route: FrameAgent[]): number => route.findIndex(a => a.place === "lockside-school" || a.from === "lockside-school");
    assert.ok(firstArrival(direct) >= 0);
    assert.equal(at(alternate, 3).navigation, "detour");
    // Under 5s ticks (0ac2cf6), tick 3 is still inside home-alder; by tick 7 both walkers are on opposite block sides.
    assert.ok(Math.abs(at(pose(at(alternate, 7)), 0) - at(pose(at(direct, 7)), 0)) > 10);
    assert.ok(firstArrival(alternate) >= firstArrival(direct));
    for (const frame of waiting.slice(3, 6)) {
      assert.equal(frame.navigation, "blocked");
      assert.deepEqual(frame.at, at(waiting, 3).at);
    }
    assert.ok(firstArrival(waiting) > 6 && firstArrival(waiting) > firstArrival(direct));
  }
});

test("a closed entrance delays the bus rider and holds the driver's physical car in its home bay until the walk reopens", () => {
  const project = canalMetropolis(3);
  delete project.liveSession?.publicTransport; // A saved city with the original one-tick bus stop.
  const input = sessionInput(projectFiles(project));
  const closed = morning(input, homeEntrance(input), 7, 48);
  const cars = closed.map(frame => carOf(frame, "car:spindle-003"));
  const rider = closed.map(frame => agentOf(frame, "orbit-006"));
  const driver = closed.map(frame => agentOf(frame, "spindle-003"));
  for (let tick = 4; tick < 7; tick++) {
    assert.equal(at(driver, tick).footStage, "access");
    assert.equal(at(driver, tick).navigation, "blocked");
    assert.deepEqual(at(cars, tick).at, at(cars, 0).at);
    assert.equal(at(rider, tick).stage, "access");
    assert.equal(at(rider, tick).navigation, "blocked");
  }
  assert.deepEqual(at(closed, 5).vehicles?.find(v => v.mode === "bus")?.passengers, []);
  const start = pose(at(cars, 0));
  const drove = cars.findIndex(car => pose(car).some((n, i) => n !== start[i]));
  const boarded = rider.findIndex(a => a.stage === "riding");
  assert.ok(drove >= 7 && boarded >= 7);
  assert.equal(cars.at(-1)?.place, "lockside-works");
  assert.equal(driver.at(-1)?.place, "lockside-works");
  assert.equal(rider.at(-1)?.place, "lockside-works");
});
