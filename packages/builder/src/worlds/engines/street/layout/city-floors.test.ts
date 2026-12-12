import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "vitest";
import { gridSociety } from "../../../../simulation/cities/index.ts";
import { streetMesh } from "./city-blocks.ts";
import { floorInPlan, floorInWorld, cityLayout } from "../../../shared/layout/index.ts";
import type { CityPlace, CutawayPlace } from "../../../shared/layout/index.ts";

const built = (place: CityPlace): place is CityPlace & CutawayPlace => !!place.shell;

test("grid floors retain their original layout and record the authored fixtures in the drawing", () => {
  const city = cityLayout(gridSociety(3));
  streetMesh(city);
  let drawn = "", layout = "";
  for (const place of [...city.places.values()].filter(built)) {
    assert.equal(place.frame, undefined, place.id);
    for (let floor = 0; floor < place.plan.floors.length; floor++) {
      const world = floorInWorld(place, floor);
      assert.deepEqual(world, floorInPlan(place, floor), place.id + " floor " + floor);
      drawn += JSON.stringify(world);
      layout += JSON.stringify({ ...world, faces: undefined, fixtures: undefined });
    }
  }
  // The digest of every neutral grid floor as the grid layout drew it before footprint frames: update it only with a
  // change meant to redraw grid interiors. It last moved when each place kind got an interior of its own (a bakery's
  // counter and ovens, a classroom's rows of desks) instead of office desks, and then when a home's kitchen table got
  // four chairs, so a family of four eats together, when a venue's back room was marked for its staff only, when
  // home seats got furniture measures for posed bodies and the kitchen a place to cook at the hob, and when rooms were
  // furnished from the interior kit (each floor lists its fixtures; the living room's plant steps off the wall; a
  // kitchen has places at its stove and fridge, the stove's keeping its measures for the cook's pose).
  // Homes also have places to use the screen, stand by the window and work at the sink.
  // The cafe uses metric fixtures and leaves the full seat clear of the chair back.
  assert.equal(createHash("sha1").update(layout).digest("hex").slice(0, 12), "45d86e7a46b6");
  assert.equal(createHash("sha1").update(drawn).digest("hex").slice(0, 12), "9a271a39e1f7");
});
