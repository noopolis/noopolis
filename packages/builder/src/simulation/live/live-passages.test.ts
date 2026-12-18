import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { engineModule } from "./live-engine.ts";
import type { LiveSession, SessionInput } from "./live-types.ts";
import { addNarrowPassages, narrowPassages } from "./live-passages.ts";

describe("narrow passages", () => {
  it("puts one alternating disc on each short crossing and none on long crossings or other walkways", () => {
    const nodes = [[0, 0, 0, 0], [1, 0, 0, 0], [10, 0, 0, 0], [10, 0, 8, 0], [20, 0, 0, 0], [20.5, 0, 0, 0]];
    const links = [
      [1, 0, "walk/crossing/a", { lanes: 3 }], [0, 1, "walk/crossing/a", { lanes: 3 }],
      [2, 3, "walk/crossing/b", { lanes: 3 }],
      [4, 5, "walk/sidewalk/c"],
      [1, 2],
    ];
    assert.deepEqual(narrowPassages({ nodes, links }), [{ node: 0, radius: 6, approach: 16, alternate: 6 }]);
    assert.deepEqual(narrowPassages({}), []);
    // A crossing that already has a disc, such as one over a road, keeps it.
    assert.deepEqual(narrowPassages({ nodes, links, conflicts: [{ node: 0, radius: 1.6, approach: 14 }] }), []);
  });

  it("adds the passages after the discs a navigation already has, and only where crowds flow in groups", () => {
    const nodes = [[0, 0, 0, 0], [1, 0, 0, 0], [10, 0, 0, 0]];
    const links = [[0, 1, "walk/crossing/a", { lanes: 3 }]];
    const road = { node: 2, radius: 1.6, approach: 14 };
    const grouped = { nodes, links, conflicts: [road], flow_groups: true };
    addNarrowPassages(grouped);
    assert.deepEqual(grouped.conflicts, [road, { node: 0, radius: 6, approach: 16, alternate: 6 }]);
    const loose = { nodes, links, conflicts: [road] };
    addNarrowPassages(loose);
    assert.deepEqual(loose.conflicts, [road]);
  });

  it("holds the opposing walker outside the passage, then lets both finish in the bundled engine", async () => {
    const engine: { createSession(input: SessionInput): LiveSession } =
      await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"));
    const world = `simfile_version: "0.2"
name: passage
clock: { seed: passage, tick: 1s, sim_per_tick: 1s }
places:
  west: { at: w, classes: [apron] }
  east: { at: e, classes: [apron] }
map:
  points:
    w: [-20, 0]
    x: [0, 0]
    e: [20, 0]
  ways:
    - { chain: "w - x - e", section: crossing, classes: [walkway] }
movement_profiles:
  walker: { speed: 2, size: [0.65, 0.65, 1.7], classes: [walkway], rest_classes: [apron] }
access:
  base: { profile: walker, senses: [sense:agenda, sense:here], affordances: [affordance:go] }
policies:
  goer: { kind: goal_seeker, margin: 0s }
cohorts:
  a: { count: 1, seed: a, policy: goer, access: base, start: from, anchors: { from: [west], to: [east] }, goals: [{ at: to, by: "00:00" }] }
  b: { count: 1, seed: b, policy: goer, access: base, start: from, anchors: { from: [east], to: [west] }, goals: [{ at: to, by: "00:00" }] }
navigation:
  trip_detail: everyone
  conflicts:
    - { node: x, radius: 6, approach: 16, alternate: 6 }
`;
    const session = engine.createSession({
      world, manifests: {}, seed: "passage", organizationRoot: "", publicVariables: [],
      places: { west: {}, east: {} }, cohortIds: ["a", "b"], minutesPerTick: 1 / 60,
      settings: { version: 1, warnings: [], world: "Simfile", ticks: 40, worldOnly: true, startMinute: 0 },
    });
    const arrivals = new Set<string>();
    let tookTurns = false;
    for (let tick = 0; tick < 40; tick++) {
      const { frame, events } = session.step();
      const distances = frame.agents.flatMap(agent => agent.at?.[0] !== undefined ? [Math.abs(agent.at[0])] : []);
      if (distances.some(d => d < 6) && distances.some(d => d >= 16)) tookTurns = true;
      for (const event of events) if (event.kind === "presence.arrived" && event.actor) arrivals.add(event.actor);
    }
    assert.ok(tookTurns, "one walker waits at the approach while the other crosses");
    assert.deepEqual(arrivals, new Set(["a.0", "b.0"]));
  });
});
