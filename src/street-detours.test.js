import assert from "node:assert/strict";
import test from "node:test";
import { engineModule } from "./live-engine.js";
import { sessionInput } from "./live-input.js";
import { projectFiles } from "./spawnfile.js";
import { canalMetropolis } from "./canal-ward.js";
import { verifyClearance } from "../scripts/verify-clearance.mjs";

const { createSession } = await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"));

function observe(input, change, ticks) {
  const run = createSession(input), frames = [];
  for (let tick = 0; tick < ticks; tick++) {
    if (tick === change?.tick) run.scheduleNavigation([change]);
    const { frame, sample } = run.step();
    verifyClearance(sample, input.bodySizes);
    frames.push(frame);
  }
  return frames;
}

test("an active Canal driver reaches the same bay by a different avenue after a live closure", () => {
  const project = canalMetropolis();
  delete project.liveSession.publicTransport; // Original exported bay assignments.
  const input = sessionInput(projectFiles(project));
  const open = observe(input, null, 12);
  const interrupted = observe(input, { tick: 3, section: "avenue/4/2", closed: true }, 12);
  const echo = frames => frames.map(frame => frame.vehicles.find(car => car.id === "car:echo-050"));
  const direct = echo(open), detour = echo(interrupted);
  assert.deepEqual(direct.slice(0, 3), detour.slice(0, 3));
  const driver = frame => frame.agents.find(agent => agent.id === "echo-050");
  assert.equal(direct[2].place, "home-chalk");
  assert.equal(driver(open[2]).from, "home-chalk");
  assert.equal(driver(open[2]).footStage, "access");
  assert.equal(detour[4].navigation, "detour");
  assert.ok(Math.hypot(direct[4].at[0] - detour[4].at[0], direct[4].at[2] - detour[4].at[2]) > 10);
  const arrival = frames => frames.findIndex(frame => driver(frame).place === "switchyard-works");
  assert.ok(arrival(open) > 0 && arrival(interrupted) > arrival(open));
  const parked = detour.findIndex(car => car.place === "switchyard-works");
  assert.equal(driver(interrupted[parked]).footStage, "egress");
  assert.deepEqual(direct.at(-1).at, detour.at(-1).at);
  assert.equal(direct.at(-1).parking, detour.at(-1).parking);
  assert.equal(interrupted[0].agents.length, 200);
});

test("the scheduled buses detour and keep visiting their original signed stops", () => {
  const input = sessionInput(projectFiles(canalMetropolis(12)));
  const open = observe(input, null, 22);
  const closed = observe(input, { tick: 2, section: "street/1/2", closed: true }, 22);
  const id = "bus/canal-metropolis/1", bus = frame => frame.vehicles.find(b => b.id === id);
  assert.equal(bus(closed[2]).layoverUntil, 3);
  assert.equal(bus(closed[3]).navigation, "detour");
  assert.ok(closed.at(-1).vehicles.find(body => body.mode === "train").lap >= 1);
  const consecutiveStops = frames => frames.map(bus).map(b => b.stop).filter(Boolean)
    .filter((stop, i, all) => !i || stop !== all[i - 1]);
  const expected = consecutiveStops(open), observed = consecutiveStops(closed);
  assert.ok(observed.length >= 4);
  assert.deepEqual(observed, expected.slice(0, observed.length));
  assert.ok(closed.some(frame => bus(frame).passengers.length > 0));
});
