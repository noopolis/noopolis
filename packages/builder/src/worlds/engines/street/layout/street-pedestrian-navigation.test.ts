import assert from "node:assert/strict";
import { test } from "vitest";
import { compileProject, parseProjectWorld, prefixSidecarFiles, validateSociety } from "@noopolis/model";
import { liveSessionFiles, prepareSession } from "../../../../simulation/live/index.ts";
import { gridSociety, amsterdamSociety } from "../../../../simulation/catalog/index.ts";
import type { NavWorld } from "./navigation-test-support.ts";

test("crowd-enabled grid worlds keep public walk and ride courses out of private interiors and off the vehicle door node", () => {
  const society = gridSociety(3, { layout: "metropolis" });
  if (society.people[0]?.trips?.[0]) society.people[0].trips[0].mode = "Bus";
  society.population = "population/amsterdam-centre";
  const project = validateSociety(society);
  const files = compileProject(project, liveSessionFiles);
  const world = parseProjectWorld(files, "preview/Simfile").world as unknown as NavWorld;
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

test("outdoor park resting spots keep clear of every other visitor's walk/entry corridor", () => {
  const input = prepareSession(amsterdamSociety()).input;
  assert.ok(input);
  const world = parseProjectWorld(
    { Simfile: input.world, ...prefixSidecarFiles("Simfile", input.worldFiles ?? {}) },
    "Simfile",
  ).world as unknown as NavWorld & {
    navigation: NavWorld["navigation"] & { foot_spacing?: number; foot_places?: Record<string, Record<string, number>> };
  };
  const nodes = world.navigation.nodes;
  const spacing = world.navigation.foot_spacing ?? 0.455;
  const outdoor = new Set((amsterdamSociety().outdoorPlaces ?? []).map((p) => p.id));
  const spotsByPlace = new Map<string, number[]>();
  for (const map of Object.values(world.navigation.foot_places ?? {})) {
    for (const [place, node] of Object.entries(map)) {
      if (!outdoor.has(place)) continue;
      let list = spotsByPlace.get(place);
      if (!list) spotsByPlace.set(place, list = []);
      list.push(node);
    }
  }
  let checked = 0;
  for (const [place, spots] of spotsByPlace) {
    // The way in and every other visitor's path to their own spot.
    const links = world.navigation.links.filter(([, , section]) => section === `walk/entry/${place}` || section === `walk/park-path/${place}`);
    for (const [a, b] of links) {
      const pa = nodes[a], pb = nodes[b];
      if (!pa || !pb) continue;
      const vx = pb[0]! - pa[0]!, vz = pb[2]! - pa[2]!, len2 = vx * vx + vz * vz;
      if (len2 < 1e-6) continue;
      for (const spot of spots) {
        if (spot === a || spot === b) continue;
        const ps = nodes[spot];
        if (!ps) continue;
        const t = Math.max(0, Math.min(1, ((ps[0]! - pa[0]!) * vx + (ps[2]! - pa[2]!) * vz) / len2));
        const d = Math.hypot(ps[0]! - (pa[0]! + t * vx), ps[2]! - (pa[2]! + t * vz));
        checked++;
        assert.ok(d > spacing, `${place}: spot ${spot} is ${d.toFixed(3)}m from link ${a}->${b} (<= ${spacing})`);
      }
    }
  }
  assert.ok(checked > 0, "checked outdoor entry links against visitor resting spots");
});
