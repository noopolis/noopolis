import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids } from "../../../shared/layout/index.ts";
import { cityById } from "./city-registry.ts";
import { mapLandmark } from "./city-map-landmarks.ts";
import { decodeCityMap } from "./city-map-data.ts";
import type { CityMapFiles } from "./city-map-settled.ts";
import { buenosAiresLandmarks } from "./buenos-aires-landmark-builders.ts";

const city = cityById("buenos-aires");
for (const [area, key, height] of [
  ["obelisco", "14-9", 67.5], ["casa-rosada", "16-9", 26], ["teatro-colon", "14-9", 37],
  ["congreso", "13-10", 80], ["palacio-barolo", "14-10", 100],
] as const) {
  test(area + " is drawn from the named, settled footprint on its page", () => {
    const file = new URL("../../../../../../registry/cities/buenos-aires/pages/" + key + ".json", import.meta.url);
    const map = decodeCityMap(city.id, JSON.parse(readFileSync(file, "utf8")) as CityMapFiles, "kept");
    const feature = city.areas.find(each => each.id === area)!;
    const building = map.buildings.find(each => each.name === feature.name && !each.hidden);
    assert.ok(building);
    const landmark = mapLandmark(map, building);
    assert.ok(landmark);
    assert.equal(landmark, buenosAiresLandmarks["buenos-aires/" + area]);
    const mesh = citySolids();
    assert.equal(landmark.draw(mesh, map, building), height / 2.4);
    assert.ok(mesh.faces.length > 10);
    assert.ok(mesh.faces.every(face => face.points.every(point => point.every(Number.isFinite))));
    const highest = Math.max(...mesh.faces.flatMap(face => face.points.map(point => point[1]!)));
    assert.ok(Math.abs(highest * 2.4 - height) < .01);
    assert.ok(landmark.plan(map, building, []).floors.length >= 2);
  });
}
