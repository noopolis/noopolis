import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "vitest";
import { gridSociety } from "../../../../simulation/cities/index.ts";
import { streetMesh } from "./city-blocks.ts";
import { floorInPlan, floorInWorld, cityLayout } from "../../../shared/layout/index.ts";
import type { CityPlace, CutawayPlace } from "../../../shared/layout/index.ts";

const built = (place: CityPlace): place is CityPlace & CutawayPlace => !!place.shell;

test("grid floors retain the reviewed plan, contact heights and authored fixtures", () => {
  const city = cityLayout(gridSociety(3));
  streetMesh(city);
  // Split the reviewed neutral grid baseline by address, floor and layer. A fixture
  // redraw can change the drawing without moving a single seat or walking surface.
  // The press records its desk camera anchor. Kitchens and baths use metric fixture
  // heights, including the matching hand targets in the three home plans.
  const baseline = new Map([
    ["north-press floor 0", ["39336bce22d7", "ecbaf8e843b8"]],
    ["north-clinic floor 0", ["af511e48c89a", "552764d51dac"]],
    ["north-school floor 0", ["6859d7ab7af4", "adeced9db086"]],
    ["north-bakery floor 0", ["9b09da6514d8", "502d28386465"]],
    ["home-1 floor 0", ["e333c5dd5d6a", "f2699db9a025"]],
    ["home-2 floor 0", ["932077bf0311", "964171f0280f"]],
    ["home-3 floor 0", ["d1eafa80b6be", "2a6e8c9203a1"]],
  ]);
  const digest = (value: object) => createHash("sha1").update(JSON.stringify(value)).digest("hex").slice(0, 12);
  for (const place of [...city.places.values()].filter(built)) {
    assert.equal(place.frame, undefined, place.id);
    for (let floor = 0; floor < place.plan.floors.length; floor++) {
      const world = floorInWorld(place, floor);
      assert.deepEqual(world, floorInPlan(place, floor), place.id + " floor " + floor);
      const key = place.id + " floor " + floor;
      const expected = baseline.get(key);
      assert.ok(expected, "unexpected " + key);
      assert.equal(digest({ ...world, faces: undefined, fixtures: undefined }), expected[0], key + " plan");
      assert.equal(digest(world), expected[1], key + " drawing");
      baseline.delete(key);
    }
  }
  assert.deepEqual([...baseline.keys()], [], "missing grid floors");
});
