import assert from "node:assert/strict";
import { test } from "vitest";
import { bodyScaleOf, householdMeals, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { citySurfaceIndex, floorInWorld, robotSeatHeight, streetLocator, streetNavigation } from "../../../shared/layout/index.ts";
import { loadStreetData, streetContext } from "./street-paths-context.ts";

test("the Almagro couple sit on the visible surfaces, with their shins beyond the front edge", async () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  await loadStreetData(project);
  const city = streetContext(project)()!.city;
  const home = city.places.get("home-mara-julian")!;
  const locate = streetLocator(city, project, streetNavigation(city, project).resolve);
  const floor = floorInWorld(home.building, home.floor);
  const xs = floor.faces.flatMap(f => f.points.map(p => p[0]!)), zs = floor.faces.flatMap(f => f.points.map(p => p[2]!));
  const surfaces = citySurfaceIndex([Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)], floor.faces);
  const breakfast = householdMeals(project).get(home.id)!.breakfast;
  for (const [index, person] of home.members.entries()) {
    const wash = breakfast.end + index * 8;
    assert.equal(locate.houseSpot(home.id, person.id, wash + 1)?.room, "bath");
    for (const [minute, room] of [[420, "living"], [breakfast.start + 1, "kitchen"], [wash + 9, "bedroom"]] as const) {
      const spot = locate.houseSpot(home.id, person.id, minute);
      assert.ok(spot && spot.room === room && spot.posture === "seated");
      const [x, y, z] = spot.at, size = bodyScaleOf(person) * floor.sy, top = y + robotSeatHeight * size;
      assert.ok(Math.abs(surfaces.sample(x, z, false, top + .01) - top) < .001, room + " supports the pelvis");
      const shin = .26 * size, ahead = surfaces.sample(x + shin * Math.cos(spot.heading), z + shin * Math.sin(spot.heading), false, top + .001);
      assert.ok(ahead < top - .15 * size, room + " has space for bent legs");
    }
  }
  const [a, b] = home.members.map(p => locate.houseSpot(home.id, p.id, breakfast.start + 1)!);
  assert.ok(a && b);
  assert.ok(Math.cos(a.heading - b.heading) < -.99, "the two diners face each other");
});
