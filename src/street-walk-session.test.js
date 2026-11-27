import assert from "node:assert/strict";
import test from "node:test";
import { canalMetropolis } from "./canal-ward.js";
import { engineModule } from "./live-engine.js";
import { sessionInput } from "./live-input.js";
import { projectFiles } from "./spawnfile.js";

const { createSession } = await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"));
const entrance = "walk/entrance/-58w.884/-58w.8wa";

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
  const open = morning(input, null, null, 8);
  const detour = morning(input, "walk/sidewalk/-afu.0/-afu.8wa", null, 8);
  const stopped = morning(input, entrance, 6, 8);
  for (const id of ["relay-001", "echo-002"]) {
    const agent = frame => frame.agents.find(a => a.id === id);
    const direct = open.map(agent), alternate = detour.map(agent), waiting = stopped.map(agent);
    assert.equal(direct[4].place, "lockside-school");
    assert.equal(alternate[3].navigation, "detour");
    assert.ok(Math.abs(alternate[3].at[0] - direct[3].at[0]) > 10);
    assert.equal(alternate[5].place, "lockside-school");
    for (const frame of waiting.slice(3, 6)) {
      assert.equal(frame.navigation, "blocked");
      assert.deepEqual(frame.at, waiting[3].at);
    }
    assert.equal(waiting[7].place, "lockside-school");
  }
});

test("a closed entrance delays the bus rider and holds the driver's physical car in its home bay until the walk reopens", () => {
  const project = canalMetropolis(3);
  delete project.liveSession.publicTransport; // A saved city with the original one-tick bus stop.
  const input = sessionInput(projectFiles(project));
  const closed = morning(input, entrance, 7, 14);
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
  assert.equal(cars[9].place, "lockside-works");
  assert.equal(rider[9].stage, "riding");
  assert.equal(rider[13].place, "lockside-works");
});
