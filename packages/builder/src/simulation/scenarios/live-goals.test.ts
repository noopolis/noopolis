import assert from "node:assert/strict";
import { test } from "vitest";
import { compileProject, parseProjectWorld, validateSociety, type SimWorld } from "@noopolis/model";
import { amsterdamSociety, berlinSociety } from "../catalog/index.ts";
import { liveSessionFiles } from "../live/live-design.ts";

test("real-transit societies compile named residents into Simfile 0.2 goal actors with trait-driven mode preferences", () => {
  const project = validateSociety(berlinSociety());
  const files = compileProject(project, liveSessionFiles);
  const world = parseProjectWorld(files, "preview/Simfile").world;

  assert.equal(world.simfile_version, "0.2");
  assert.equal(world.instruments?.planner?.kind, "route_planner");
  assert.equal(world.navigation?.foot_detail, "adaptive");
  assert.ok(world.access?.["resident-planner"], "installs resident planner access set");

  const actors = world.actors ?? {};
  assert.equal(Object.keys(actors).length, project.people.length);

  // Bike-loving resident gets bicycle enabled in their policy; transit commuter prefers rail/subway over walk.
  const bikeLover = project.people.find((p) => p.traits?.some((t) => /bike/i.test(t)));
  const commuter = project.people.find((p) => p.traits?.some((t) => /transit/i.test(t)));
  assert.ok(bikeLover && commuter);

  const bikePolicy = world.policies?.[actors[bikeLover.id]?.policy ?? ""];
  const commuterPolicy = world.policies?.[actors[commuter.id]?.policy ?? ""];
  assert.equal(bikePolicy?.kind, "goal_seeker");
  assert.equal(bikePolicy?.estimate, "planner");
  assert.ok((bikePolicy?.modes?.["bicycle"] ?? 0) > (bikePolicy?.modes?.["walk"] ?? 0), "bike lover prefers bicycle");
  assert.equal(commuterPolicy?.modes?.["bicycle"] ?? 0, 0, "non-cyclist commuter does not bike");
  assert.ok((commuterPolicy?.modes?.["train"] ?? 0) > (commuterPolicy?.modes?.["walk"] ?? 0), "commuter prefers S-Bahn over walk");
  assert.ok((commuterPolicy?.modes?.["subway"] ?? 0) > (commuterPolicy?.modes?.["walk"] ?? 0), "commuter prefers U-Bahn over walk");

  // Every place standing node is unique so Simfile's planner uses its fast non-shared-spot graph path.
  const usedNodes = new Map<number, string>();
  for (const [placeId, place] of Object.entries(world.places ?? {})) {
    if (typeof place.at !== "number") continue;
    assert.equal(usedNodes.has(place.at), false, `${placeId} shares walk node ${place.at} with ${usedNodes.get(place.at)}`);
    usedNodes.set(place.at, placeId);
  }
});

test("named goal residents rest at distinct indoor/park spots off shared street doorways while cohorts stay out of private interiors", () => {
  for (const society of [amsterdamSociety(), berlinSociety()]) {
    const project = validateSociety(society);
    const files = compileProject(project, liveSessionFiles);
    const world = parseProjectWorld(files, "preview/Simfile").world as SimWorld & {
      navigation?: { foot_starts?: Record<string, number>; foot_places?: Record<string, Record<string, number>> };
    };
    const starts = world.navigation?.foot_starts ?? {};
    const places = world.navigation?.foot_places ?? {};
    const streetNodes = new Set(Object.values(world.places ?? {}).map((p) => p.at).filter((n): n is number => typeof n === "number"));

    // Every named resident has a personal starting spot off the public street doorway nodes.
    assert.equal(Object.keys(starts).length, project.people.length);
    for (const [actorId, node] of Object.entries(starts)) {
      assert.equal(streetNodes.has(node), false, `${actorId} starts on public street node ${node}`);
    }
    // Every visited destination for named residents has a distinct per-visitor resting spot off public doorways.
    for (const [actorId, byPlace] of Object.entries(places)) {
      assert.ok(project.people.some((p) => p.id === actorId), `cohort member ${actorId} must not be in foot_places`);
      for (const [placeId, node] of Object.entries(byPlace)) {
        assert.equal(streetNodes.has(node), false, `${actorId} rests at ${placeId} on public street node ${node}`);
      }
    }
  }
});
