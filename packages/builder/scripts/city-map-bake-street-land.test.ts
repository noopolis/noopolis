import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { cityMap, loadCityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { decodeStreetIndex, decodeStreetTile, type CityStreetIndexFile, type CityStreetTileFile } from "../src/worlds/engines/street/layout/city-map-street.ts";
import { mappedLand } from "./city-map-bake-street-land.ts";

const cityDir = fileURLToPath(new URL("../../registry/cities/amsterdam/", import.meta.url));

test("no street lamp, bench or bin of the registers stands on empty land outside the map's streets", async () => {
  await loadCityMap("amsterdam");
  const read = <T>(file: string): T => JSON.parse(readFileSync(join(cityDir, file), "utf8")) as T;
  const file = read<CityStreetIndexFile>("street.json"), index = decodeStreetIndex(file), onMap = mappedLand(cityMap("amsterdam"));
  const placed = file.tiles.flatMap((key) => {
    const [column = 0, row = 0] = key.split("_").map(Number);
    return decodeStreetTile(read<CityStreetTileFile>(`street/${key}.json`), index.origin, index.tileSize, column, row, index.unit).furniture;
  });
  expect(placed.length).toBeGreaterThan(4000);
  expect(placed.filter(({ at }) => !onMap(at[0], at[1]))).toHaveLength(0);
  expect(readdirSync(join(cityDir, "street")).sort()).toEqual(file.tiles.map((key) => `${key}.json`).sort());
});
