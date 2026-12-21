// A place up inside a landmark (Berlin's Sphere café, 207 m up the Fernsehturm) is named, found and opened where it is.
import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { berlinSociety } from "../../../../simulation/cities/index.ts";
import { metropolisFloor } from "../../../shared/layout/index.ts";
import { cityMapScene } from "./city-map-scene.ts";

const scene = cityMapScene(validateSociety(berlinSociety()), false, false);
const tower = scene.buildings.get("fernsehturm")!;
const floor = tower.frame?.guestFloor ?? 0;

test("a place up a landmark is labelled at its own floor, not the landmark's tip, and needs no lettering to show", () => {
  assert.ok(tower.frame && floor > 0, "the Sphere café is the tower's guest floor");
  const base = tower.frame.levels[floor]!, next = tower.frame.levels[floor + 1]!;
  const y = tower.anchor[1];
  assert.ok(y > base && y < next, "label at " + y.toFixed(1) + " between the floor's " + base.toFixed(1) + " and " + next.toFixed(1));
  assert.equal(tower.unlettered, true, "no name in the mesh, so the label stands in at every zoom");
  assert.equal(tower.roofSign, undefined);
});

test("opening a place up a landmark goes to its guests' floor, and to a member's own floor for them", () => {
  const site = scene.places.get("fernsehturm")!;
  assert.equal(metropolisFloor(site), floor, "the Sphere opens, not the ground pavilion");
  const member = tower.plan.floors.findIndex((rooms) => rooms.some((room) => room.people.length));
  const person = tower.plan.floors[member]!.flatMap((room) => room.people)[0]!;
  assert.equal(metropolisFloor(site, person.id), member);
});
