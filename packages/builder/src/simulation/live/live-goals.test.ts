import assert from "node:assert/strict";
import { test } from "vitest";
import { parse } from "yaml";
import { compileProject, validateSociety, type SimWorld } from "@noopolis/model";
import { berlinSociety } from "../catalog/berlin-society.ts";
import { liveSessionFiles } from "./live-design.ts";

test("real-transit societies compile named residents into Simfile 0.2 goal actors with trait-driven mode preferences", () => {
  const project = validateSociety(berlinSociety());
  const files = compileProject(project, liveSessionFiles);
  const world = parse(String(files["preview/Simfile"])) as SimWorld;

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
