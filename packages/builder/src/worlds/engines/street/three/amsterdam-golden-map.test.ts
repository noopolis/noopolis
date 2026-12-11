// The Amsterdam golden for its baked map bytes, its settlement and the decoded map.
// city-golden-test-support.ts says how to take new values.
import { describe, it } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { fileHash, goldenCheck, hash, type Golden } from "./city-golden-test-support.ts";

const MAP_FILE = new URL("../../../../../../registry/cities/amsterdam/map.json", import.meta.url);
const SETTLED_FILE = new URL("../../../../../../registry/cities/amsterdam/settled.json", import.meta.url);

const GOLDEN: Golden = {
  // Updated for the tree register's trees (drawn as instances, out of the tiles) and the Nieuwe Kerk and Zuiderkerk.
  mapFile: "39734d99eb8a50c3",
  settledFile: "cf454d9d2e92254f",
  buildings: 17292,
  hidden: 47,
  // Squares keep off the water (cut along the banks, a fountain's basin left open).
  decoded: "7f865608ed5ff9fa",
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
