import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, expect, it } from "vitest";
import { amsterdamSociety } from "../src/simulation/cities/index.ts";
import { pinLook } from "../src/worlds/core/index.ts";
import { cityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { STREET_ASSET_KINDS, type CityStreetIndexFile, type CityStreetTileFile } from "../src/worlds/engines/street/layout/city-map-street.ts";
import { provideStreetIndex, provideStreetTile, resetStreetTiles } from "../src/worlds/engines/street/layout/city-street-tiles.ts";
import { cityBackdrop } from "../src/worlds/engines/street/three/city-backdrop.ts";
import { nearLevel } from "../src/worlds/engines/street/three/street-ground-heights.ts";
import { boxBody, placedBody } from "../src/worlds/engines/street/three/street-prop-bodies.ts";
import { amsterdamStreetMesh, STREET_CAR_SPECS } from "../src/worlds/shared/three/index.ts";
import { loadStreetModels } from "./city-map-bake-street-fixed.ts";
import { sweptByVehicles } from "./city-map-bake-street-paths.ts";

const cityDir = fileURLToPath(new URL("../../registry/cities/amsterdam/", import.meta.url));
const inWay: Record<string, string[]> = {};
let swept: ReturnType<typeof sweptByVehicles>;

// Every near tile of the city, drawn as a visitor sees it, against the ground each bus, tram and car body sweeps.
beforeAll(async () => {
  await loadStreetModels();
  swept = sweptByVehicles(amsterdamSociety());
  const read = <T>(file: string): T => JSON.parse(readFileSync(join(cityDir, file), "utf8")) as T;
  provideStreetIndex("amsterdam", read<CityStreetIndexFile>("street.json"));
  for (const file of readdirSync(join(cityDir, "street"))) {
    const [column = 0, row = 0] = file.replace(".json", "").split("_").map(Number);
    provideStreetTile("amsterdam", column, row, read<CityStreetTileFile>(`street/${file}`));
  }
  const kinds = new Map(STREET_ASSET_KINDS.map((kind) => [amsterdamStreetMesh(kind, "near"), kind.startsWith("bike-") ? "bicycle" : kind]));
  const { tiles } = cityBackdrop(cityMap("amsterdam"), new Set()), near = nearLevel(tiles);
  while (tiles.prepare && !tiles.prepare());
  const hit = (what: string, x: number, z: number): void => { (inWay[what] ??= []).push(`${x.toFixed(1)},${z.toFixed(1)}`); };
  for (let column = 0; column * near.size < tiles.width; column++) for (let row = 0; row * near.size < tiles.depth; row++) {
    if (!near.box(column, row)) continue;
    const { cars = [], props = [] } = near.build(column, row);
    for (const { id, at: [x, , z], yaw } of cars) {
      const { lengthM, widthM } = STREET_CAR_SPECS[id];
      if (swept.all.meets(boxBody([x, z], Math.atan2(Math.cos(yaw), -Math.sin(yaw)), lengthM, widthM, 0.6, 1.8))) hit("car", x, z);
    }
    for (const prop of props) if (!prop.bob && swept.all.meets(placedBody(prop))) hit(kinds.get(prop.near) ?? "railing", prop.at[0], prop.at[2]);
  }
}, 240_000);
afterAll(() => { resetStreetTiles(); pinLook(null); });

it("sweeps every bus and tram line and the lanes of the road traffic", () => {
  for (const line of ["line-bus-18", "line-bus-22", "line-bus-42", "line-tram-2", "line-tram-19"]) expect(swept.lines).toContain(line);
  expect(swept.lanes).toBeGreaterThan(40); // whole streets: pieces that follow each other are one lane
});
for (const what of ["bicycle", "car", "street-bike-rack", "street-bench", "street-bin"]) {
  it(`stands no ${what} in the way of a moving vehicle`, () => { expect(inWay[what] ?? []).toEqual([]); });
}
