// @ts-nocheck
import assert from "node:assert/strict";
import { test } from "vitest";
import { parse } from "yaml";
import { canalMetropolis } from "../../../../simulation/catalog/index.ts";
import { engineModule, sessionInput } from "../../../../simulation/live/index.ts";
import { projectFiles } from "../../../../simulation/export/index.ts";

const { createSession } = await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"));
function homeEntrance(input) {
  const { navigation, routes } = parse(input.world);
  const schoolRun = Object.values(routes).find(r => r.from === "home-alder" && r.to === "lockside-school");
  const { via } = schoolRun.walk;
  const sections = new Map(navigation.links.map(([a, b, section]) => [a + "/" + b, section]));
  const door = via.slice(1).map(([, b], i) => sections.get(via[i][1] + "/" + b)).find(s => s?.startsWith("walk/entrance/"));
  assert.ok(door, "the school run passes through the street entrance of the family home");
  return door;
}

function morning(input, section, reopen, ticks) {
  const run = createSession(input), frames = [];
  if (section) run.scheduleNavigation([{ tick: 0, section, closed: true }]);
  for (let tick = 0; tick < ticks; tick++) {
    if (section && tick === reopen) run.scheduleNavigation([{ tick, section, closed: false }]);
    frames.push(run.step().frame);
  }
  return frames;
}

test("a school run can detour around a blocked sidewalk and waits for its only closed door", () => {
  const input = sessionInput(projectFiles(canalMetropolis(1)));
  const open = morning(input, null, null, 12);
  const detour = morning(input, "walk/sidewalk/-afu.0/-afu.8wa", null, 12);
  const stopped = morning(input, homeEntrance(input), 6, 12);
  for (const id of ["relay-001", "echo-002"]) {
    const agent = frame => frame.agents.find(a => a.id === id);
    const direct = open.map(agent), alternate = detour.map(agent), waiting = stopped.map(agent);
    const firstArrival = route => route.findIndex(a => a.place === "lockside-school" || a.from === "lockside-school");
    assert.ok(firstArrival(direct) >= 0);
    assert.equal(alternate[3].navigation, "detour");
    assert.ok(Math.abs(alternate[3].at[0] - direct[3].at[0]) > 10);
    assert.ok(firstArrival(alternate) >= firstArrival(direct));
    for (const frame of waiting.slice(3, 6)) {
      assert.equal(frame.navigation, "blocked");
      assert.deepEqual(frame.at, waiting[3].at);
    }
    assert.ok(firstArrival(waiting) > 6 && firstArrival(waiting) > firstArrival(direct));
  }
});

test("a closed entrance delays the bus rider and holds the driver's physical car in its home bay until the walk reopens", () => {
  const project = canalMetropolis(3);
  delete project.liveSession.publicTransport; // A saved city with the original one-tick bus stop.
  const input = sessionInput(projectFiles(project));
  const closed = morning(input, homeEntrance(input), 7, 24);
  const cars = closed.map(frame => frame.vehicles.find(v => v.id === "car:spindle-003"));
  const rider = closed.map(frame => frame.agents.find(a => a.id === "orbit-006"));
  const driver = closed.map(frame => frame.agents.find(a => a.id === "spindle-003"));
  for (let tick = 4; tick < 7; tick++) {
    assert.equal(driver[tick].footStage, "access");
    assert.equal(driver[tick].navigation, "blocked");
    assert.deepEqual(cars[tick].at, cars[0].at);
    assert.equal(rider[tick].stage, "access");
    assert.equal(rider[tick].navigation, "blocked");
  }
  assert.deepEqual(closed[5].vehicles.find(v => v.mode === "bus").passengers, []);
  const drove = cars.findIndex(car => car.at.some((n, i) => n !== cars[0].at[i]));
  const boarded = rider.findIndex(a => a.stage === "riding");
  assert.ok(drove >= 7 && boarded >= 7);
  assert.equal(cars.at(-1).place, "lockside-works");
  assert.equal(driver.at(-1).place, "lockside-works");
  assert.equal(rider.at(-1).place, "lockside-works");
});
