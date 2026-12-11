import assert from "node:assert/strict";
import { test } from "vitest";
import { loadCityPageFiles } from "#city-maps";
import { Surface } from "../../../shared/three/index.ts";
import { decodeCityMap } from "../layout/city-map-data.ts";
import { cityById } from "../layout/city-registry.ts";
import { shellOf } from "./city-backdrop-buildings.ts";
import { streetFronts } from "./city-backdrop-porteno.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
import { DetailIndex } from "./city-detail-index.ts";
import { groundPalette } from "./city-ground-layers.ts";
import { shopFront, tortoniFront } from "./city-porteno-signs.ts";

test("the Tortoni entrance fronts Avenida de Mayo and the terrace stands in the vereda", async () => {
  const id = "buenos-aires", address = cityById(id).projection.project(-34.60869, -58.378306);
  const map = decodeCityMap(id, await loadCityPageFiles(id, "15-10"), "kept");
  const index = new DetailIndex(map);
  const fronts = map.buildingsNear(...address, 6).flatMap(building => {
    const shell = shellOf(building, building, id);
    return streetFronts(index, shell).filter(edge => tortoniFront(index, shell, edge)).map(edge => ({shell, edge}));
  });
  assert.equal(fronts.length, 1);
  const {shell, edge} = fronts[0]!, sink = new BackdropSink(1024);
  shopFront(sink, index, shell, edge, 0);
  const vertices = sink.result();
  let tables = 0;
  for (let offset = 0; offset < vertices.length; offset += 6)
    if (vertices[offset + 2]! > 32.4 && vertices[offset + 1]! < .8) tables++;
  assert.ok(tables > 30);
  assert.equal(groundPalette(id).sidewalk.surface, Surface.vereda);
  assert.equal(groundPalette(id).pedestrian.surface, Surface.adoquines);
});
