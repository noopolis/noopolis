import assert from "node:assert/strict";
import { test } from "vitest";
import { parse } from "yaml";
import { compileProject, validateSociety } from "@noopolis/model";
import { liveSessionFiles } from "../../../../simulation/live/index.ts";
import { canalMetropolis } from "../../../../simulation/catalog/index.ts";
import type { NavWorld } from "./navigation-test-support.ts";

test("crowd-enabled legacy worlds keep public walk and ride courses out of private interiors and off the vehicle door node", () => {
  const society = canalMetropolis(3);
  society.population = "population/amsterdam-centre";
  const project = validateSociety(society);
  const files = compileProject(project, liveSessionFiles);
  const world = parse(String(files["preview/Simfile"])) as NavWorld;
  const nodes = world.navigation.nodes;
  const indoorNodes = new Set<number>();
  for (const [a, b, section] of world.navigation.links) {
    if (section?.startsWith("walk/door/") || section?.startsWith("walk/stairs/")) {
      indoorNodes.add(a);
      indoorNodes.add(b);
    }
  }

  // Collect the physical vehicle door node at each stop from ride.exit starts (which always start at the door).
  const doorNodes = new Set<number>();
  for (const route of Object.values(world.routes ?? {})) {
    const exitStart = route.ride?.exit?.via?.[0]?.[1];
    if (exitStart !== undefined) doorNodes.add(exitStart);
    const reverseAccessStart = route.ride?.access?.reverse_via?.[0]?.[1];
    if (reverseAccessStart !== undefined) doorNodes.add(reverseAccessStart);
  }

  let checkedWalk = 0;
  let checkedRide = 0;
  let checkedDoorSeparation = 0;
  for (const [routeId, route] of Object.entries(world.routes ?? {})) {
    if (route.walk?.by_agent && route.walk.via?.length) {
      checkedWalk++;
      for (const [, node] of route.walk.via) {
        assert.equal(
          indoorNodes.has(node),
          false,
          `shared walk route ${routeId} enters indoor node ${node} (${JSON.stringify(nodes[node])})`,
        );
      }
    }
    if (route.ride?.access?.via?.length) {
      checkedRide++;
      const accessEnd = route.ride.access.via.at(-1)?.[1];
      for (const [, node] of route.ride.access.via) {
        assert.equal(indoorNodes.has(node), false, `shared ride.access ${routeId} enters indoor node ${node}`);
      }
      if (accessEnd !== undefined && doorNodes.size > 0) {
        checkedDoorSeparation++;
        assert.equal(
          doorNodes.has(accessEnd),
          false,
          `shared ride.access ${routeId} ends on vehicle door node ${accessEnd} instead of an off-aisle waiting bay`,
        );
      }
    }
  }
  assert.ok(checkedWalk > 0, "verified shared walk routes stay public");
  assert.ok(checkedRide > 0, "verified shared ride.access routes stay public");
  assert.ok(checkedDoorSeparation > 0, "verified shared ride.access ends off the vehicle door node");
});
