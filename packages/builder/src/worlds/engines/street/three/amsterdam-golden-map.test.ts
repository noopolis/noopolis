// The Amsterdam golden for its baked map bytes, its settlement and the decoded map.
// city-golden-test-support.ts says how to take new values.
import { describe, it } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { fileHash, goldenCheck, hash, type Golden } from "./city-golden-test-support.ts";

const MAP_FILE = new URL("../../../../../../registry/cities/amsterdam/map.json", import.meta.url);
const SETTLED_FILE = new URL("../../../../../../registry/cities/amsterdam/settled.json", import.meta.url);

const GOLDEN: Golden = {
  // Updated for the tree register's trees (drawn as instances, out of the tiles) and the Nieuwe Kerk and Zuiderkerk.
  // Three lamps and five bollards stand beside the lanes that cars drive.
  mapFile: "a201cc96c51e4a10",
  settledFile: "cf454d9d2e92254f",
  buildings: 17292,
  // Bridge piers and service slabs mapped as buildings are hidden under the bridge decks.
  hidden: 79,
  // Buildings carry their 3D BAG roofs (roofs.json) and the credit names the 3D BAG.
  // Retain the fitted outline and close rounding seams. Complex flat roofs use surveyed median heights.
  // The decoded map includes the refitted 3D BAG roof regions and the Koepelkerk landmark.
  // 61 roof pieces stop at the highest corner measured on their own faces (scripts/city-roofs-fit.ts).
  decoded: "cf91fb11cf0f8bdd",
};

describe("Amsterdam golden: map", () => {
  const map = cityMap("amsterdam");
  const check = goldenCheck("Amsterdam map", GOLDEN);

  it("bakes the same map bytes and settlement", () => {
    check("mapFile", fileHash(MAP_FILE));
    check("settledFile", fileHash(SETTLED_FILE));
  });

  it("decodes the same map", () => {
    check("buildings", map.buildings.length);
    check("hidden", map.buildings.filter((b) => b.hidden).length);
    // The decoded map now names its city; everything it held before is unchanged.
    check("decoded", hash({ ...map, city: undefined, buildingsNear: undefined }));
  });
}, 600_000);
