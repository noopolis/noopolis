import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import { decodeCityMap } from "../layout/city-map-data.ts";
import { mergeCityMapFiles } from "../layout/city-map-merge.ts";
import type { CityMapFiles } from "../layout/city-map-settled.ts";
import { treeKindOf } from "../layout/city-tree-species.ts";
import { joinedTrees } from "./city-paged-trees.ts";
import { cityTreeField } from "./city-tree-field.ts";
import { paintedFronts } from "./city-backdrop-porteno.ts";
import { cityBackdrop } from "./city-backdrop.ts";

const page = (key: string) => JSON.parse(readFileSync(new URL(
  "../../../../../../registry/cities/buenos-aires/pages/" + key + ".json", import.meta.url), "utf8")) as CityMapFiles;

test("streamed pages keep trees and window fronts without allocating unused light maps", () => {
  const map = decodeCityMap("buenos-aires", page("11-6"), "kept");
  const inner = cityBackdrop(map, new Set()), streamed = cityBackdrop(map, new Set(), { streamed: true });
  for (const backdrop of [inner, streamed]) while (!backdrop.tiles.prepare!());
  assert.ok(inner.light?.()?.data.byteLength);
  assert.equal(streamed.light?.(), null);
  assert.equal(streamed.trees?.()?.count, map.trees.length);
});

test("Caminito paint follows the named street in La Boca", () => {
  const map = decodeCityMap("buenos-aires", page("16-13"), "kept");
  const fronts = paintedFronts(map)!;
  assert.ok(fronts.size > 3 && fronts.size < map.buildings.length / 5);
  assert.ok(map.buildings.some(building => building.name?.includes("Cachafaz") && fronts.has(building.index)));
  assert.equal(paintedFronts(decodeCityMap("buenos-aires", page("11-6"), "kept"))?.size, 0);
});

test("the register preserves species, height and position across the working map and streamed pages", () => {
  assert.deepEqual(["Jacaranda mimosifolia", "Handroanthus impetiginosus", "Ceiba speciosa", "Platanus x acerifolia"].map(treeKindOf),
    ["jacaranda", "lapacho", "silk-floss", "plane"]);
  const pages = [page("10-6"), page("11-6")];
  const maps = pages.map(files => decodeCityMap("buenos-aires", files, "kept"));
  const merged = mergeCityMapFiles(pages, [], [0, 0, 0, 0]);
  const all = decodeCityMap("buenos-aires", merged, "kept");
  const index = all.trees.findIndex(([east, south]) => east === 318.2 && south === -1466.9);
  assert.equal(all.treeKinds?.[index], "jacaranda");
  assert.equal(all.treeHeights?.[index], 8);
  const field = joinedTrees(maps.map(map => cityTreeField(map)!))!;
  assert.equal(field.count, all.trees.length);
  const colour = (day: number) => field.instances(day).slice(index * field.stride + 7, index * field.stride + 10);
  const november = colour(318), january = colour(15);
  assert.ok(november[2]! > november[1]! && january[2]! < january[1]!);
  assert.deepEqual(field.instances(318), cityTreeField(all)!.instances(318));
});
