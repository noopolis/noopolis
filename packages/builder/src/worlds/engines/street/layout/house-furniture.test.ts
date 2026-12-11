import assert from "node:assert/strict";
import { test } from "vitest";
import { bodyScaleOf, householdMeals, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { citySurfaceIndex, fixturesInUse, floorInWorld, robotSeatHeight, streetLocator, streetNavigation } from "../../../shared/layout/index.ts";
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
  const occupiedCushions = new Set<number>();
  for (const [index, person] of home.members.entries()) {
    const wash = breakfast.end + index * 8;
    assert.equal(locate.houseSpot(home.id, person.id, wash + 1)?.room, "bath");
    for (const [minute, room] of [[420, "living"], [breakfast.start + 12, "kitchen"], [wash + 9, "bedroom"]] as const) {
      const spot = locate.houseSpot(home.id, person.id, minute);
      assert.ok(spot && spot.room === room && spot.posture === "seated");
      const [x, y, z] = spot.at, size = bodyScaleOf(person) * floor.sy, top = y + robotSeatHeight * size;
      assert.ok(Math.abs(surfaces.sample(x, z, false, top + .01) - top) < .001, room + " supports the pelvis");
      if (room === "living" || room === "bedroom") {
        // Check the whole hip contact patch against a single horizontal mesh face, in the sitter's frame.
        const c = Math.cos(spot.heading), s = Math.sin(spot.heading);
        const support = floor.faces.findIndex(face => {
          if (!face.points.every(p => Math.abs(p[1]! - top) < .001)) return false;
          const forward = face.points.map(p => (p[0]! - x) * c + (p[2]! - z) * s);
          const across = face.points.map(p => (p[2]! - z) * c - (p[0]! - x) * s);
          return Math.min(...forward) <= -.14 * size && Math.max(...forward) >= .14 * size &&
            Math.min(...across) <= -.18 * size && Math.max(...across) >= .18 * size;
        });
        assert.notEqual(support, -1, person.id + "'s hips must fit inside the " + room + " seat footprint");
        if (room === "living") {
          const back = surfaces.sample(x - .38 * size * c, z - .38 * size * s, false, top + .65 * size);
          assert.ok(back > top + .2 * size, "both residents face away from the backrest");
          assert.ok(!occupiedCushions.has(support), "each person has a separate cushion");
          occupiedCushions.add(support);
          const corners = floor.faces[support]!.points;
          const middle = (axis: number) => corners.reduce((sum, p) => sum + p[axis]!, 0) / corners.length;
          assert.ok(Math.hypot(middle(0) - x, middle(2) - z) < .001, "hips are centred along and across the cushion");
        }
      }
      const shin = .26 * size, ahead = surfaces.sample(x + shin * Math.cos(spot.heading), z + shin * Math.sin(spot.heading), false, top + .001);
      assert.ok(ahead < top - .15 * size, room + " has space for bent legs");
    }
  }
  const [a, b] = home.members.map(p => locate.houseSpot(home.id, p.id, breakfast.start + 12)!);
  assert.ok(a && b);
  assert.ok(Math.cos(a.heading - b.heading) < -.99, "the two diners face each other");
});

test("as breakfast starts in the Almagro flat, one of the couple cooks at the stove and the other opens the fridge", async () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  await loadStreetData(project);
  const city = streetContext(project)()!.city;
  const home = city.places.get("home-mara-julian")!;
  const locate = streetLocator(city, project, streetNavigation(city, project).resolve);
  const floor = floorInWorld(home.building, home.floor), start = householdMeals(project).get(home.id)!.breakfast.start;
  const used = home.members.map((person) => {
    const spot = locate.houseSpot(home.id, person.id, start + 1);
    assert.equal(spot?.posture, "working");
    return [...fixturesInUse(floor.fixtures ?? [], [{ at: spot!.at, walking: false }])].map((id) => id.split(":")[1]);
  });
  assert.deepEqual(used, [["kit/stove/0"], ["kit/fridge"]]);
});
