// The city tour on a live Amsterdam morning: the session the page plays shows every kind of moment the tour tells
// (a boarding, a cafe, a ride, a commute and a vehicle heading to a change) before the rush is over, and each one
// shows a body that very frame carries, either following it or looking at its boarding stop. Nightly only: it compiles and plays the whole city.
import assert from "node:assert/strict";
import { test } from "vitest";
import { prepareSession } from "../../../../simulation/live/index.ts";
import { loadEngine } from "../../../../simulation/world/world-test-support.ts";
import { findMoments, frameVehicles, type MomentKind } from "./city-moments.ts";
import { amsterdamMoments } from "./city-moments-test-support.ts";

test("a live Amsterdam morning shows every kind of tour moment, each showing a body the frame carries", { timeout: 600000 }, async () => {
  const { createSession } = await loadEngine();
  const { project, world } = await amsterdamMoments();
  const { input, error } = prepareSession(project);
  assert.ok(input, error);
  const session = createSession(input), seen = new Map<MomentKind, string>();
  const wanted: MomentKind[] = ["board", "chat", "ride", "commute", "journey"];
  for (let tick = 0; tick < 1800 && seen.size < wanted.length; tick++) {
    const { frame } = session.step();
    if (tick % 10) continue;
    const agents = new Set(frame.agents.map(agent => agent.id));
    const vehicles = new Map(frameVehicles(frame).map(vehicle => [vehicle.id, vehicle]));
    for (const moment of findMoments(frame, world)) {
      const label = moment.key + " shows a body of tick " + frame.tick;
      if (moment.subject.type === "spot") {
        assert.equal(moment.kind, "board", label);
        const vehicle = moment.vehicle && vehicles.get(moment.vehicle);
        assert.ok(vehicle && moment.stop && moment.subject.at, label);
        assert.deepEqual(moment.subject.at, world.stopAt?.(vehicle.service, moment.stop), label);
        assert.ok(frame.agents.some(agent => agent.service === vehicle.service && agent.board === moment.stop
          && agent.stage === "waiting" && world.person(agent.id)), label);
      } else {
        assert.ok((moment.subject.type === "agent" ? agents : vehicles).has(moment.subject.id), label);
      }
      if (!seen.has(moment.kind)) seen.set(moment.kind, frame.tick + ": " + moment.caption);
    }
  }
  assert.deepEqual([...seen.keys()].sort(), [...wanted].sort(), JSON.stringify(Object.fromEntries(seen)));
});
