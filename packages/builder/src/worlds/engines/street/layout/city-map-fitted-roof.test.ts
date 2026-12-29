import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { expect, it } from "vitest";
import type { MapBuilding } from "./city-map-buildings.ts";
import { heldRoof } from "./city-map-fitted-roof.ts";
import type { RoofModel } from "./city-map-roof-model.ts";

it("lets a surveyed roof's faces go when nobody draws them, and reads the same faces again", async () => {
  setFlagsFromString("--expose_gc");
  const gc = runInNewContext("gc") as () => void, ring = [[0, 0], [4, 0], [4, 4], [0, 4]] as [number, number][];
  let reads = 0;
  const read = (): RoofModel => {
    reads++;
    return { base: 0, pieces: [{ planes: [{ x: 0, z: 0, h: 3, gx: 0.2, gz: 0 }], region: ring }] };
  };
  const roof = heldRoof(read, 0, { rings: [ring] } as unknown as MapBuilding);
  const first = JSON.stringify(roof.pieces);
  // One draw sees one set of faces.
  expect(roof.pieces).toBe(roof.pieces);
  expect(reads).toBe(1);
  await new Promise((done) => setTimeout(done, 0));
  gc();
  expect(JSON.stringify(roof.pieces)).toBe(first);
  expect(reads).toBe(2);
});
