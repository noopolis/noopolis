import assert from "node:assert/strict";
import { test } from "vitest";
import { loadCityPageFiles } from "#city-maps";
import { decodeCityMap } from "../layout/city-map-data.ts";
import { eaveOf } from "../layout/city-map-places.ts";
import { drawnBuilding, sharedGround, SLIVER } from "../layout/city-map-settle.ts";
import { paintedFronts } from "./city-backdrop-porteno.ts";
import { shellOf } from "./city-backdrop-buildings.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
import { DetailIndex } from "./city-detail-index.ts";
import { caminitoLamp, drawCaminito, galleryEdges } from "./city-caminito.ts";

const id = "buenos-aires";
test("Tejido separates the two-storey Cachafaz front from its neighbours and preserves their real heights", async () => {
  const page = await loadCityPageFiles(id, "16-13"), map = decodeCityMap(id, page, "kept");
  const index = new DetailIndex(map), painted = paintedFronts(map)!;
  const shop = map.buildings.find(building => building.name === "Cachafaz Caminito")!;
  assert.ok(painted.has(shop.index));
  assert.equal(page.map.buildings.height[shop.index], 56);
  assert.deepEqual(shop.box, [2232.9,2245.8,1452.5,1458.8]);
  const shell = shellOf(shop,shop,id);
  assert.ok(shell.gable);
  assert.ok(Math.abs((shell.gable.eave - shell.floor) - eaveOf(shop,id)) < 1e-6);
  const fronts = map.buildings.filter(building => painted.has(building.index) && galleryEdges(index,building).length);
  assert.ok(fronts.length >= 15);
  assert.ok(fronts.filter(building => building.top * 2.4 < 6).length > fronts.length / 2);
  assert.ok(fronts.some(building => building.top * 2.4 > 10));
  for (const front of fronts) {
    for (const other of map.buildingsNear(...front.centre,18).filter(drawnBuilding)) assert.ok(sharedGround(front,other) <= SLIVER);
  }
  const sink = new BackdropSink(1024);
  drawCaminito(sink,index,shop,shell.gable.eave);
  assert.ok(sink.floats > 1000 && sink.result().every(Number.isFinite));
  assert.ok(caminitoLamp(sink,index,[2236.2,1448.5]));
  const glass = sink.result().filter((channel, i) => i % 6 === 5 && channel < 0);
  assert.ok(glass.length && glass.every(value => Math.abs(value + 3.39) < .001));
  assert.equal(caminitoLamp(sink,index,[2100,1400]),false);
});
