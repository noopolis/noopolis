import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "vitest";
import { gridSociety } from "../../../../simulation/catalog/index.ts";
import { streetMesh } from "./city-blocks.ts";
import { floorInPlan, floorInWorld } from "../../../shared/layout/city-floors.ts";
import { cityLayout } from "../../../shared/layout/city-layout.ts";
import type { CityPlace } from "../../../shared/layout/city-layout.ts";
import type { CutawayPlace } from "../../../shared/layout/interior-types.ts";

const built = (place: CityPlace): place is CityPlace & CutawayPlace => !!place.shell;

test("a grid world's floors are their own plan, drawn exactly as before footprints had frames", () => {
  const city = cityLayout(gridSociety(3));
  streetMesh(city);
  let drawn = "";
  for (const place of [...city.places.values()].filter(built)) {
    assert.equal(place.frame, undefined, place.id);
    for (let floor = 0; floor < place.plan.floors.length; floor++) {
      const world = floorInWorld(place, floor);
      assert.deepEqual(world, floorInPlan(place, floor), place.id + " floor " + floor);
      drawn += JSON.stringify(world);
    }
  }
  // The digest of every neutral grid floor as the grid layout drew it before footprint frames: update it only with a
  // change meant to redraw grid interiors. Interiors are seeded from each resident's record, so it last moved when
  // the residents became mechanical NPCs with no runtime.
  assert.equal(createHash("sha1").update(drawn).digest("hex").slice(0, 12), "ae7c1adf32b5");
});
