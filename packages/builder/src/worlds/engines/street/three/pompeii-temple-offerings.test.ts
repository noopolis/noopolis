// Guards for the gifts on the altars: they lie on the drawn altar, not over it or in it, and only while a rite runs.
import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids, eyeCamera } from "../../../shared/layout/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT as M } from "../layout/city-map-format.ts";
import { drawTempleOfIsis } from "../layout/pompeii-landmark-isis.ts";
import { drawTempleOfVenus } from "../layout/pompeii-landmark-district.ts";
import { drawTempleOfApollo, drawTempleOfJupiter } from "../layout/pompeii-landmark-forum.ts";
import { TEMPLE_SITES } from "../layout/pompeii-temple-sites.ts";
import { APOLLO, CAPITOLIUM, ISIS_TEMPLE, VENUS, venueBuilding } from "../layout/pompeii-venue-schedule.ts";
import { stoneOf } from "../layout/pompeii-venue-solids-test-support.ts";
import { offeringItems, offeringSpot } from "./pompeii-temple-offerings.ts";

const map = cityMap("pompeii");
const draw = { [APOLLO]: drawTempleOfApollo, [CAPITOLIUM]: drawTempleOfJupiter, [ISIS_TEMPLE]: drawTempleOfIsis, [VENUS]: drawTempleOfVenus };

test("bread, wine and fruit lie on the altar's top", () => {
  for (const site of TEMPLE_SITES) {
    const m = citySolids(), { at: [x, y, z], turn: [c, s] } = offeringSpot(map, site)!;
    draw[site.venue]!(m, map, venueBuilding(map, site.venue)!);
    const stone = stoneOf(m.faces, 0.5);
    for (const [along, across] of [[-0.42, 0.04], [-0.08, 0.17], [0.17, 0.2], [0.46, 0.08]] as const) {
      const a = along / M, b = across / M, over = (y - Math.max(...stone.heights(x + a * c - b * s, z + a * s + b * c))) * M * 100;
      assert.ok(over > -1.5 && over < 1.5, `${site.venue}: ${over.toFixed(1)} cm over the altar at ${along}`);
    }
  }
});

test("the gifts are there while a rite runs and gone at night", () => {
  for (const [venue, rite] of [[APOLLO, 460], [CAPITOLIUM, 505], [ISIS_TEMPLE, 860], [VENUS, 630]] as const) {
    const { at } = offeringSpot(map, TEMPLE_SITES.find((site) => site.venue === venue)!)!, eye = [at[0], at[1] + 0.3, at[2] + 3 / M];
    const camera = eyeCamera(eye, 0, 0.1, 60, 1600, 1000), drawn = (minute: number): number => offeringItems(map, minute, camera).filter((item) => item.at[0] === at[0]).length;
    assert.equal(drawn(rite), 1, `${venue} during the rite`);
    assert.equal(drawn(22 * 60 + 10), 0, `${venue} at night`);
  }
});
